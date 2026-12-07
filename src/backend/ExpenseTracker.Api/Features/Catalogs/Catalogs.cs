using ExpenseTracker.Api.Infrastructure;
using ExpenseTracker.Api.Features.ExpenseSharing;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Catalogs;

public sealed record CategoryLimitDto(string Amount, string Currency, string Spent, decimal UsedPercent, bool Exceeded, DateOnly From, DateOnly To);
public sealed record CategoryLimitRequest(string? Amount, string? Currency, int Version);
public sealed record CatalogItemDto(Guid Id, string Name, string? Code, bool Archived, int Version, string? Icon = null,
    CategoryLimitDto? Limit = null, bool IsPartner = false, string Scope = "mine");
public sealed record CatalogRequest(string Name, bool Archived, int Version, string? Icon = null, Guid? ConnectionId = null);
public sealed record CatalogDto(IReadOnlyList<CatalogItemDto> Categories);

public sealed class CatalogService(Database db, TimeProvider clock, Partnerships partnerships, ILogger<CatalogService>? logger = null)
{
    public Task<CatalogDto> List(User user, CancellationToken ct) => List(user, ct, null);

    public async Task<CatalogDto> List(User user, CancellationToken ct, Partnerships.Connection? connection)
    {
        connection ??= await partnerships.FindConnection(user, ct);
        var activeConnection = partnerships.ActiveConnection(user.Id);
        var partnerId = connection?.Partner.Id;
        var ownRecords = db.Expenses.Where(x => !x.Deleted && x.UserId == user.Id).Select(x => x.CategoryId);
        var categories = await db.Categories.AsNoTracking().Where(x => !x.Deleted && (x.ConnectionId == null
            ? x.UserId == user.Id || x.UserId == partnerId
            : activeConnection.Contains(x.ConnectionId.Value) || ownRecords.Contains(x.Id)))
            .Select(x => new { Category = x, Active = x.ConnectionId != null && activeConnection.Contains(x.ConnectionId.Value) })
            .OrderBy(x => x.Category.Name).ThenBy(x => x.Category.Id).ToArrayAsync(ct);
        var (from, to) = Month(user);
        var limitedCategoryIds = categories.Where(x => x.Category.MonthlyLimit is not null)
            .Select(x => x.Category.Id).ToArray();
        var partnerCategoryIds = categories.Where(x => x.Active
                || (x.Category.ConnectionId is null && x.Category.UserId == partnerId))
            .Select(x => x.Category.Id).ToArray();
        var totals = limitedCategoryIds.Length > 0
            ? await db.Expenses.AsNoTracking().Where(x => !x.Deleted && x.Date >= from && x.Date <= to
                    && limitedCategoryIds.Contains(x.CategoryId)
                    && (x.UserId == user.Id
                        || (partnerId != null && x.UserId == partnerId && partnerCategoryIds.Contains(x.CategoryId))))
                .GroupBy(x => x.CategoryId)
                .Select(g => new { CategoryId = g.Key, Spent = g.Sum(x => x.Amount) })
                .ToDictionaryAsync(x => x.CategoryId, x => x.Spent, ct)
            : [];
        return new(categories.Select(x => View(user, x.Category, from, to,
            x.Active ? x.Category.ConnectionId : null, totals.GetValueOrDefault(x.Category.Id),
            x.Category.ConnectionId is null && connection is not null && x.Category.UserId == connection.Partner.Id
                ? connection.Partner.Currency : user.Currency)).ToArray());
    }

    private (DateOnly From, DateOnly To) Month(User user) => Rules.MonthBounds(Rules.Today(user, clock));

    private async Task<decimal> Spent(User user, Category category, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var expenses = db.Expenses.AsNoTracking().Where(x => !x.Deleted && x.CategoryId == category.Id
            && x.Date >= from && x.Date <= to);
        if (category.ConnectionId is { } connectionId)
            expenses = expenses.Where(x => db.ExpenseSharingMembers.Any(member =>
                member.ConnectionId == connectionId && member.UserId == x.UserId));
        else
            expenses = expenses.Where(x => x.UserId == user.Id);
        return await expenses.SumAsync(x => x.Amount, ct);
    }

    private static CatalogItemDto View(User user, Category category, DateOnly from, DateOnly to, Guid? activeConnectionId, decimal spent,
        string currency)
    {
        var scope = Partnerships.CategoryScope(user.Id, category.UserId, category.ConnectionId, activeConnectionId);
        return new(category.Id, category.Name, category.Code, category.Archived || scope == "history", category.Version,
            category.Icon ?? CategoryIcons.Default(category.Code),
            (scope is "mine" or "shared" or "partner") && category.MonthlyLimit is { } amount
                ? new(Rules.Money(amount), currency, Rules.Money(spent), decimal.Round(spent / amount * 100, 1, MidpointRounding.AwayFromZero), spent > amount, from, to)
                : null, scope == "partner", scope);
    }

    private async Task<CatalogItemDto> View(User user, Category category, CancellationToken ct)
    {
        var (from, to) = Month(user);
        var spent = category.MonthlyLimit is null ? 0 : await Spent(user, category, from, to, ct);
        return View(user, category, from, to, category.ConnectionId, spent, user.Currency);
    }

    private IQueryable<Category> ManageableCategories(User user, Guid? connectionId) => db.Categories
        .Where(x => x.ConnectionId == null ? x.UserId == user.Id : x.ConnectionId == connectionId);

    public async Task<CatalogItemDto> Category(User user, Guid? id, CatalogRequest input, CancellationToken ct)
    {
        var (locked, connection) = await partnerships.LockConnection(user, ct);
        await using var transaction = locked;
        if (id is null && input.ConnectionId is not null && input.ConnectionId != connection?.Id)
            throw new ApiError("conflict", 409);
        if (id is null && await ManageableCategories(user, connection?.Id).CountAsync(x => !x.Deleted && x.ConnectionId == input.ConnectionId, ct) >= 50)
            throw new ApiError("catalog_limit");
        var category = id is null ? new Category { UserId = user.Id, ConnectionId = input.ConnectionId }
            : await ManageableCategories(user, connection?.Id).SingleOrDefaultAsync(x => x.Id == id && !x.Deleted, ct)
                ?? throw new ApiError("not_found", 404);
        if (id is not null && category.Version != input.Version) throw new ApiError("conflict", 409);
        if (input.Icon is not null && !CategoryIcons.Contains(input.Icon)) throw new ApiError("invalid_icon");
        category.Icon = input.Icon ?? category.Icon ?? CategoryIcons.Default(category.Code);
        var name = Rules.Text(input.Name, 60);
        if (category.Name != name) category.Code = null;
        category.Name = name;
        category.Archived = input.Archived;
        if (id is null) db.Add(category);
        else category.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        logger?.LogInformation("Category saved categoryId={CategoryId} userId={UserId} created={Created} archived={Archived} version={Version}",
            category.Id, user.Id, id is null, category.Archived, category.Version);
        return await View(user, category, ct);
    }

    public async Task<CatalogItemDto> Limit(User user, Guid id, CategoryLimitRequest input, CancellationToken ct)
    {
        var (locked, connection) = await partnerships.LockConnection(user, ct);
        await using var transaction = locked;
        var category = await ManageableCategories(user, connection?.Id)
            .SingleOrDefaultAsync(x => x.Id == id && !x.Deleted, ct)
            ?? throw new ApiError("not_found", 404);
        if (category.Version != input.Version) throw new ApiError("conflict", 409);
        if (input.Amount is null)
        {
            if (input.Currency is not null) throw new ApiError("invalid_limit");
            category.MonthlyLimit = null;
            category.LimitCurrency = null;
        }
        else
        {
            category.MonthlyLimit = Rules.Amount(input.Amount, user.Currency);
            category.LimitCurrency = user.Currency;
        }
        category.Version++;
        await db.SaveChangesAsync(ct);
        var result = await View(user, category, ct);
        await transaction.CommitAsync(ct);
        logger?.LogInformation("Category limit saved categoryId={CategoryId} userId={UserId} version={Version}", id, user.Id, category.Version);
        return result;
    }

    public async Task Delete(User user, Guid id, int version, CancellationToken ct)
    {
        var (locked, connection) = await partnerships.LockConnection(user, ct);
        await using var transaction = locked;
        var category = await ManageableCategories(user, connection?.Id).SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new ApiError("not_found", 404);
        if (category.Deleted && category.Version == version + 1) return;
        if (category.ConnectionId is not null && category.Archived && category.Version == version + 1) return;
        if (category.Deleted || category.Version != version) throw new ApiError("conflict", 409);
        if (category.ConnectionId is not null)
        {
            if (!category.Archived)
            {
                category.Archived = true;
                category.Version++;
                await db.SaveChangesAsync(ct);
            }
            await transaction.CommitAsync(ct);
            logger?.LogInformation("Shared category archived categoryId={CategoryId} userId={UserId}", id, user.Id);
            return;
        }
        var expenses = db.Expenses.Where(x => x.CategoryId == id && !x.Deleted);
        await expenses.Where(x => x.UserId == user.Id).ExecuteUpdateAsync(set => set
            .SetProperty(x => x.Deleted, true).SetProperty(x => x.Version, x => x.Version + 1), ct);
        await db.Drafts.Where(x => x.CategoryId == id && x.Status == "ready" && x.ExpiresAt > clock.GetUtcNow())
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.CategoryId, (Guid?)null)
                .SetProperty(x => x.ErrorCode, x => x.ErrorCode ?? "needs_clarification")
                .SetProperty(x => x.Version, x => x.Version + 1), ct);
        category.Deleted = true;
        category.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        logger?.LogInformation("Category deleted categoryId={CategoryId} userId={UserId}", id, user.Id);
    }
}
