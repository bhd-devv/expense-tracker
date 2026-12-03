using System.Data;
using System.Security.Cryptography;
using ExpenseTracker.Api.Features.Catalogs;
using ExpenseTracker.Api.Features.Expenses;
using ExpenseTracker.Api.Features.Reports;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.ExpenseSharing;

public sealed class ExpenseSharingInvite
{
    public Guid UserId { get; set; }
    public Guid Id { get; set; }
    public string CodeHash { get; set; } = "";
    public DateTimeOffset ExpiresAt { get; set; }
}

public sealed class ExpenseSharingMember
{
    public Guid UserId { get; set; }
    public Guid ConnectionId { get; set; }
    public bool CategoriesSynchronized { get; set; }
}

public sealed record SharingStatus(Guid? ConnectionId, Guid? InviteId, DateTimeOffset? ExpiresAt);
public sealed record SharingInvitation(Guid Id, string Code, DateTimeOffset ExpiresAt);
public sealed record AcceptSharingInvitation(string Code);
public sealed record ExpenseView(Guid? ConnectionId, CatalogDto Catalog, ExpensePage Page, ReportDto Report, bool NeedsCategorySync = false);

public sealed class ExpenseSharingService(Database db, TimeProvider clock, ExpenseService expenses, CatalogService catalogs,
    SharedCategories sharedCategories)
{
    private IQueryable<ExpenseSharingMember> Membership(Guid userId) =>
        db.ExpenseSharingMembers.Where(x => x.UserId == userId);

    public async Task<SharingStatus> Status(User user, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var invite = db.ExpenseSharingInvites.Where(x => x.UserId == user.Id && x.ExpiresAt > now);
        return await db.Users.Where(x => x.Id == user.Id).Select(_ => new SharingStatus(
            Membership(user.Id).Select(x => (Guid?)x.ConnectionId).FirstOrDefault(),
            invite.Select(x => (Guid?)x.Id).FirstOrDefault(),
            invite.Select(x => (DateTimeOffset?)x.ExpiresAt).FirstOrDefault())).SingleAsync(ct);
    }

    public async Task<SharingInvitation> Invite(User user, CancellationToken ct)
    {
        await using var transaction = await db.LockUser(user, ct);
        if (await Membership(user.Id).AnyAsync(ct)) throw new ApiError("sharing_already_connected", 409);
        var now = clock.GetUtcNow();
        var invite = await db.ExpenseSharingInvites.SingleOrDefaultAsync(x => x.UserId == user.Id, ct);
        if (invite is { } pending && pending.ExpiresAt > now) throw new ApiError("sharing_invite_pending", 409);
        if (invite is null)
        {
            invite = new ExpenseSharingInvite { UserId = user.Id };
            db.ExpenseSharingInvites.Add(invite);
        }
        var bytes = RandomNumberGenerator.GetBytes(16);
        invite.Id = Guid.NewGuid();
        invite.CodeHash = Convert.ToHexString(SHA256.HashData(bytes));
        invite.ExpiresAt = now.AddHours(24);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return new(invite.Id, Convert.ToHexString(bytes), invite.ExpiresAt);
    }

    public async Task<SharingStatus> Accept(User user, AcceptSharingInvitation input, CancellationToken ct)
    {
        var code = input.Code.Trim();
        if (code.Length != 32 || !code.All(Uri.IsHexDigit)) throw new ApiError("sharing_invalid_invite", 404);
        var hash = Convert.ToHexString(SHA256.HashData(Convert.FromHexString(code)));
        var issuer = await (from invite in db.ExpenseSharingInvites
                            join owner in db.Users on invite.UserId equals owner.Id
                            where invite.CodeHash == hash
                            select new { owner.Id, owner.TelegramId }).SingleOrDefaultAsync(ct);
        if (issuer is null || issuer.Id == user.Id) throw new ApiError("sharing_invalid_invite", 404);

        await using var transaction = await db.LockUser(user, ct, issuer.TelegramId);
        var now = clock.GetUtcNow();
        if (!await db.ExpenseSharingInvites.AnyAsync(x => x.UserId == issuer.Id && x.CodeHash == hash && x.ExpiresAt > now, ct))
            throw new ApiError("sharing_invalid_invite", 404);
        if (await db.ExpenseSharingMembers.AnyAsync(x => x.UserId == user.Id || x.UserId == issuer.Id, ct))
            throw new ApiError("sharing_already_connected", 409);

        var connectionId = Guid.NewGuid();
        db.ExpenseSharingMembers.AddRange(
            new ExpenseSharingMember { UserId = issuer.Id, ConnectionId = connectionId, CategoriesSynchronized = true },
            new ExpenseSharingMember { UserId = user.Id, ConnectionId = connectionId, CategoriesSynchronized = true });
        await sharedCategories.Synchronize(user.Id, issuer.Id, ct);
        await db.ExpenseSharingInvites.Where(x => x.UserId == issuer.Id || x.UserId == user.Id).ExecuteDeleteAsync(ct);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return new(connectionId, null, null);
    }

    public async Task Cancel(User user, Guid id, CancellationToken ct)
    {
        await using var transaction = await db.LockUser(user, ct);
        await db.ExpenseSharingInvites.Where(x => x.UserId == user.Id && x.Id == id).ExecuteDeleteAsync(ct);
        await transaction.CommitAsync(ct);
    }

    public async Task Disconnect(User user, Guid id, CancellationToken ct)
    {
        var (locked, connection) = await sharedCategories.LockConnection(user, ct);
        await using var transaction = locked;
        if (connection?.Id != id) return;
        await db.ExpenseSharingMembers.Where(x => x.ConnectionId == id).ExecuteDeleteAsync(ct);
        await transaction.CommitAsync(ct);
    }

    public async Task<ExpenseView> View(User user, string? scope, DateOnly? from, DateOnly? to, Guid? categoryId,
        int page, DateOnly? reportFrom, CancellationToken ct)
    {
        if (scope is not (null or "both" or "mine" or "partner")) throw new ApiError("invalid_filter");
        var today = Rules.Today(user, clock);

        // Use one snapshot for permission, profiles, categories, expenses, and totals.
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var connection = await sharedCategories.FindConnection(user, ct);
        ExpenseSharingFilter? sharing = null;
        if (connection is not null && scope != "mine")
        {
            var categoryIds = await sharedCategories.MapToOwn(user.Id, connection.Partner.Id, ct);
            sharing = new(connection.Partner, scope != "partner", categoryIds);
        }
        var catalog = await catalogs.List(user, ct);
        var items = await expenses.List(user, from, to, categoryId, page, ct, sharing, today);
        var report = await expenses.Report(user, reportFrom ?? from, to, categoryId, ct, sharing, today);
        await transaction.CommitAsync(ct);
        return new(connection?.Id, catalog, items, report, connection is { CategoriesSynchronized: false });
    }
}

public static class ExpenseSharingEndpoints
{
    public static void MapExpenseSharing(this RouteGroupBuilder group)
    {
        group.MapGet("/expense-view", async (string? scope, DateOnly? from, DateOnly? to, Guid? categoryId, int? page,
            DateOnly? reportFrom, HttpContext context, UserService users, ExpenseSharingService sharing, CancellationToken ct) =>
            await sharing.View(await users.Current(context, ct), scope, from, to, categoryId, page ?? 0, reportFrom, ct));

        var settings = group.MapGroup("/expense-sharing");
        settings.MapGet("", async (HttpContext context, UserService users, ExpenseSharingService sharing, CancellationToken ct) =>
            await sharing.Status(await users.Current(context, ct), ct));
        settings.MapPost("/invite", async (HttpContext context, UserService users, ExpenseSharingService sharing, CancellationToken ct) =>
            await sharing.Invite(await users.Current(context, ct), ct));
        settings.MapPost("/accept", async (AcceptSharingInvitation input, HttpContext context, UserService users, ExpenseSharingService sharing, CancellationToken ct) =>
            await sharing.Accept(await users.Current(context, ct), input, ct));
        settings.MapPost("/sync-categories", async (HttpContext context, UserService users, SharedCategories categories, CancellationToken ct) =>
        {
            await categories.SynchronizeExisting(await users.Current(context, ct), ct);
            return TypedResults.NoContent();
        });
        settings.MapDelete("/invite/{id:guid}", async (Guid id, HttpContext context, UserService users, ExpenseSharingService sharing, CancellationToken ct) =>
        {
            await sharing.Cancel(await users.Current(context, ct), id, ct);
            return TypedResults.NoContent();
        });
        settings.MapDelete("/connection/{id:guid}", async (Guid id, HttpContext context, UserService users, ExpenseSharingService sharing, CancellationToken ct) =>
        {
            await sharing.Disconnect(await users.Current(context, ct), id, ct);
            return TypedResults.NoContent();
        });
    }
}
