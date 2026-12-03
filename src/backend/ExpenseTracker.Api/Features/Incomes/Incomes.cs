using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using ExpenseTracker.Api.Features.Catalogs;
using ExpenseTracker.Api.Features.ExpenseSharing;
using ExpenseTracker.Api.Features.Reports;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Incomes;

public sealed record IncomeInput(string Amount, Guid CategoryId, string Description, DateOnly Date, int Version);
public sealed record CreateIncomeRequest(Guid RequestId, string Amount, Guid CategoryId, string Description, DateOnly? Date);
public sealed record IncomeDto(Guid Id, string Amount, string Currency, Guid CategoryId, string Description, DateOnly Date, int Version, bool IsPartner = false);
public sealed record IncomePage(IReadOnlyList<IncomeDto> Items, int Page, bool HasMore, string Total, string Currency, IReadOnlyList<ReportTotal>? Totals = null);
public sealed record IncomeCategoryRequest(Guid RequestId, string Name, string Icon, int Version, Guid? ConnectionId = null);

public sealed class IncomeService(Database db, TimeProvider clock, Partnerships partnerships)
{
    private static string Hash(params object[] values) => Convert.ToHexStringLower(
        SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(values))));
    private static IncomeDto View(Income x, User user, bool isPartner = false) =>
        new(x.Id, Rules.Money(x.Amount), user.Currency, x.CategoryId, x.Description, x.Date, x.Version, isPartner);

    private static CatalogItemDto View(User user, IncomeCategory category, Guid? activeConnectionId)
    {
        var scope = Partnerships.CategoryScope(user.Id, category.UserId, category.ConnectionId, activeConnectionId);
        return new(category.Id, category.Name, null, scope == "history", category.Version, category.Icon,
            IsPartner: scope == "partner", Scope: scope);
    }

    public async Task<CatalogDto> Categories(User user, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var connection = await partnerships.FindConnection(user, ct);
        var partnerId = connection?.Partner.Id;
        var connectionId = connection?.Id;
        var ownRecords = db.Incomes.Where(x => x.UserId == user.Id && !x.Deleted).Select(x => x.CategoryId);
        var categories = await db.IncomeCategories.AsNoTracking().Where(x => !x.Deleted && (x.ConnectionId == null
            ? x.UserId == user.Id || x.UserId == partnerId
            : x.ConnectionId == connectionId || ownRecords.Contains(x.Id)))
            .OrderBy(x => x.Name).ThenBy(x => x.Id).ToArrayAsync(ct);
        await transaction.CommitAsync(ct);
        return new(categories.Select(x => View(user, x, connectionId)).ToArray());
    }

    private IQueryable<IncomeCategory> ManageableCategories(User user, Guid? connectionId) => db.IncomeCategories
        .Where(x => x.ConnectionId == null ? x.UserId == user.Id : x.ConnectionId == connectionId);

    public async Task<CatalogItemDto> SaveCategory(User user, Guid? id, IncomeCategoryRequest input, CancellationToken ct)
    {
        var name = Rules.Text(input.Name, 60);
        if (!CategoryIcons.Contains(input.Icon)) throw new ApiError("invalid_icon");
        var hash = input.ConnectionId is { } requestedConnection ? Hash(name, input.Icon, requestedConnection) : Hash(name, input.Icon);
        var (locked, connection) = await partnerships.LockConnection(user, ct);
        await using var transaction = locked;
        IncomeCategory category;
        if (id is null)
        {
            if (input.ConnectionId is not null && input.ConnectionId != connection?.Id) throw new ApiError("conflict", 409);
            if (input.RequestId == Guid.Empty) throw new ApiError("invalid_request_id");
            var previous = await db.IncomeCategories.SingleOrDefaultAsync(x => x.Id == input.RequestId, ct);
            if (previous is not null)
            {
                if (previous.UserId != user.Id || previous.Deleted || previous.CreateHash != hash) throw new ApiError("conflict", 409);
                return View(user, previous, connection?.Id);
            }
            if (await ManageableCategories(user, connection?.Id).CountAsync(x => x.ConnectionId == input.ConnectionId && !x.Deleted, ct) >= 50) throw new ApiError("catalog_limit");
            category = new() { Id = input.RequestId, UserId = user.Id, ConnectionId = input.ConnectionId, CreateHash = hash };
            db.Add(category);
        }
        else
        {
            category = await ManageableCategories(user, connection?.Id).SingleOrDefaultAsync(x => x.Id == id && !x.Deleted, ct)
                ?? throw new ApiError("not_found", 404);
            if (category.Version != input.Version)
            {
                if (category.Version == input.Version + 1 && category.Name == name && category.Icon == input.Icon) return View(user, category, connection?.Id);
                throw new ApiError("conflict", 409);
            }
            category.Version++;
        }
        category.Name = name;
        category.Icon = input.Icon;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return View(user, category, connection?.Id);
    }

    public async Task DeleteCategory(User user, Guid id, int version, CancellationToken ct)
    {
        var (locked, connection) = await partnerships.LockConnection(user, ct);
        await using var transaction = locked;
        var category = await ManageableCategories(user, connection?.Id).SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new ApiError("not_found", 404);
        if (category.Deleted && category.Version == version + 1) return;
        if (category.Deleted || category.Version != version) throw new ApiError("conflict", 409);
        if (await db.Incomes.AnyAsync(x => x.CategoryId == id && !x.Deleted, ct)) throw new ApiError("income_category_in_use");
        category.Deleted = true;
        category.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    public async Task<IncomePage> List(User user, DateOnly? from, DateOnly? to, Guid? categoryId, int page, CancellationToken ct,
        string? scope = null)
    {
        if (page is < 0 or > 100000 || from > to) throw new ApiError("invalid_filter");
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var sharing = await Sharing(user, scope, ct);
        var query = Filter(user, from, to, categoryId, sharing);
        var rows = await query.GroupBy(x => x.UserId).Select(g => new { UserId = g.Key, Amount = g.Sum(x => x.Amount), Count = g.Count() }).ToArrayAsync(ct);
        var totals = rows.GroupBy(x => Currency(user, sharing, x.UserId)).OrderBy(x => x.Key != user.Currency).ThenBy(x => x.Key)
            .Select(g => new ReportTotal(g.Key, Rules.Money(g.Sum(x => x.Amount)), g.Sum(x => x.Count))).ToArray();
        var items = await query.OrderByDescending(x => x.Date).ThenByDescending(x => x.CreatedAt).ThenBy(x => x.Id)
            .Skip(page * 20).Take(21).ToArrayAsync(ct);
        await transaction.CommitAsync(ct);
        return new(items.Take(20).Select(x => sharing is not null && x.UserId == sharing.Partner.Id
            ? View(x, sharing.Partner, true) : View(x, user)).ToArray(), page, items.Length > 20,
            totals.FirstOrDefault()?.Amount ?? Rules.Money(0), totals.FirstOrDefault()?.Currency ?? user.Currency, totals);
    }

    private async Task<FinanceSharingFilter?> Sharing(User user, string? scope, CancellationToken ct)
    {
        if (scope is not (null or "mine" or "partner" or "both")) throw new ApiError("invalid_filter");
        if (scope is null or "mine") return null;
        var connection = await partnerships.FindConnection(user, ct);
        if (scope == "partner" && connection is null) throw new ApiError("not_found", 404);
        return connection is null ? null : new(connection, scope == "both");
    }

    private IQueryable<Income> Filter(User user, DateOnly? from, DateOnly? to, Guid? categoryId, FinanceSharingFilter? sharing)
    {
        var (monthFrom, monthTo) = Rules.MonthBounds(Rules.Today(user, clock));
        var incomes = db.Incomes.AsNoTracking().Where(x => !x.Deleted && x.Date >= monthFrom && x.Date <= monthTo
            && (from == null || x.Date >= from) && (to == null || x.Date <= to) && (categoryId == null || x.CategoryId == categoryId));
        if (sharing is null) return incomes.Where(x => x.UserId == user.Id);

        var partnerId = sharing.Partner.Id;
        var includeOwn = sharing.IncludeOwn;
        var activeConnectionId = sharing.Connection.Id;
        var visibleCategories = db.IncomeCategories.Where(x => x.ConnectionId == null || x.ConnectionId == activeConnectionId).Select(x => x.Id);
        return incomes.Where(x => (includeOwn && x.UserId == user.Id)
            || (x.UserId == partnerId && visibleCategories.Contains(x.CategoryId)));
    }

    private static string Currency(User user, FinanceSharingFilter? sharing, Guid ownerId) =>
        sharing is not null && ownerId == sharing.Partner.Id ? sharing.Partner.Currency : user.Currency;

    public async Task<ReportDto> Report(User user, DateOnly? from, DateOnly? to, Guid? categoryId, CancellationToken ct, string? scope = null)
    {
        if (from > to) throw new ApiError("invalid_filter");
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var sharing = await Sharing(user, scope, ct);
        var rows = await Filter(user, from, to, categoryId, sharing).GroupBy(x => new { x.UserId, x.CategoryId })
            .Select(g => new { g.Key.UserId, g.Key.CategoryId, Amount = g.Sum(x => x.Amount), Count = g.Count() }).ToArrayAsync(ct);
        await transaction.CommitAsync(ct);
        var grouped = rows.GroupBy(x => Currency(user, sharing, x.UserId)).OrderBy(x => x.Key != user.Currency).ThenBy(x => x.Key).ToArray();
        return new(grouped.Select(g => new ReportTotal(g.Key, Rules.Money(g.Sum(x => x.Amount)), g.Sum(x => x.Count))).ToArray(),
            grouped.SelectMany(g => g.GroupBy(x => x.CategoryId)
                .Select(category => new { category.Key, Amount = category.Sum(x => x.Amount), Count = category.Sum(x => x.Count) })
                .OrderByDescending(x => x.Amount).ThenBy(x => x.Key)
                .Select(x => new ReportRow(g.Key, x.Key, Rules.Money(x.Amount), x.Count))).ToArray());
    }

    public async Task<IncomeDto> Create(User user, CreateIncomeRequest input, CancellationToken ct)
    {
        if (input.RequestId == Guid.Empty) throw new ApiError("invalid_request_id");
        var amount = Rules.Amount(input.Amount, user.Currency);
        var description = Rules.Text(input.Description);
        if (input.Date == DateOnly.MinValue) throw new ApiError("invalid_date");
        // Hash the requested date (including null), so retrying after midnight preserves the first resolved date.
        var hash = Hash(amount, input.CategoryId, description, input.Date?.ToString("yyyy-MM-dd") ?? "today");
        await using var transaction = await db.LockUser(user, ct);
        var previous = await db.Incomes.SingleOrDefaultAsync(x => x.Id == input.RequestId, ct);
        if (previous is not null)
        {
            if (previous.UserId != user.Id || previous.Deleted || previous.CreateHash != hash) throw new ApiError("conflict", 409);
            return View(previous, user);
        }
        await RequireCategory(user, input.CategoryId, ct);
        var income = new Income
        {
            Id = input.RequestId,
            UserId = user.Id,
            Amount = amount,
            CategoryId = input.CategoryId,
            Description = description,
            Date = input.Date ?? Rules.Today(user, clock),
            CreatedAt = clock.GetUtcNow(),
            CreateHash = hash
        };
        db.Add(income);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return View(income, user);
    }

    public async Task<IncomeDto> Edit(User user, Guid id, IncomeInput input, CancellationToken ct)
    {
        var amount = Rules.Amount(input.Amount, user.Currency);
        var description = Rules.Text(input.Description);
        if (input.Date == DateOnly.MinValue) throw new ApiError("invalid_date");
        await using var transaction = await db.LockUser(user, ct);
        var income = await db.Incomes.SingleOrDefaultAsync(x => x.UserId == user.Id && x.Id == id && !x.Deleted, ct)
            ?? throw new ApiError("not_found", 404);
        if (income.Version != input.Version)
        {
            if (income.Version == input.Version + 1 && income.Amount == amount && income.CategoryId == input.CategoryId
                && income.Description == description && income.Date == input.Date) return View(income, user);
            throw new ApiError("conflict", 409);
        }
        if (income.CategoryId != input.CategoryId) await RequireCategory(user, input.CategoryId, ct);
        income.Amount = amount;
        income.Description = description;
        income.CategoryId = input.CategoryId;
        income.Date = input.Date;
        income.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return View(income, user);
    }

    public async Task Delete(User user, Guid id, int version, CancellationToken ct)
    {
        await using var transaction = await db.LockUser(user, ct);
        var income = await db.Incomes.SingleOrDefaultAsync(x => x.UserId == user.Id && x.Id == id, ct) ?? throw new ApiError("not_found", 404);
        if (income.Deleted && income.Version == version + 1) return;
        if (income.Deleted || income.Version != version) throw new ApiError("conflict", 409);
        income.Deleted = true;
        income.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    private async Task RequireCategory(User user, Guid id, CancellationToken ct)
    {
        var activeConnection = partnerships.ActiveConnection(user.Id);
        if (!await db.IncomeCategories.AnyAsync(x => x.Id == id && !x.Deleted && (x.ConnectionId == null
            ? x.UserId == user.Id : activeConnection.Contains(x.ConnectionId.Value)), ct)) throw new ApiError("invalid_category");
    }
}

public static class IncomeEndpoints
{
    public static void MapIncomes(this RouteGroupBuilder group)
    {
        group.MapGet("/income-categories", async (HttpContext context, UserService users, IncomeService incomes, CancellationToken ct) =>
            await incomes.Categories(await users.Current(context, ct), ct));
        group.MapPost("/income-categories", async (IncomeCategoryRequest input, HttpContext context, UserService users, IncomeService incomes, CancellationToken ct) =>
            await incomes.SaveCategory(await users.Current(context, ct), null, input, ct));
        group.MapPut("/income-categories/{id:guid}", async (Guid id, IncomeCategoryRequest input, HttpContext context, UserService users, IncomeService incomes, CancellationToken ct) =>
            await incomes.SaveCategory(await users.Current(context, ct), id, input, ct));
        group.MapDelete("/income-categories/{id:guid}", async (Guid id, int version, HttpContext context, UserService users, IncomeService incomes, CancellationToken ct) =>
        {
            await incomes.DeleteCategory(await users.Current(context, ct), id, version, ct);
            return Results.NoContent();
        });
        group.MapGet("/incomes", async (DateOnly? from, DateOnly? to, Guid? categoryId, int? page, string? scope, HttpContext context, UserService users, IncomeService incomes, CancellationToken ct) =>
            await incomes.List(await users.Current(context, ct), from, to, categoryId, page ?? 0, ct, scope));
        group.MapGet("/income-reports", async (DateOnly? from, DateOnly? to, Guid? categoryId, string? scope, HttpContext context, UserService users, IncomeService incomes, CancellationToken ct) =>
            await incomes.Report(await users.Current(context, ct), from, to, categoryId, ct, scope));
        group.MapPost("/incomes", async (CreateIncomeRequest input, HttpContext context, UserService users, IncomeService incomes, CancellationToken ct) =>
            await incomes.Create(await users.Current(context, ct), input, ct));
        group.MapPut("/incomes/{id:guid}", async (Guid id, IncomeInput input, HttpContext context, UserService users, IncomeService incomes, CancellationToken ct) =>
            await incomes.Edit(await users.Current(context, ct), id, input, ct));
        group.MapDelete("/incomes/{id:guid}", async (Guid id, int version, HttpContext context, UserService users, IncomeService incomes, CancellationToken ct) =>
        {
            await incomes.Delete(await users.Current(context, ct), id, version, ct);
            return Results.NoContent();
        });
    }
}
