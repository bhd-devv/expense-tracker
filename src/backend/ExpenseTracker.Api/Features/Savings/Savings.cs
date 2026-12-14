using System.Data;
using ExpenseTracker.Api.Features.Catalogs;
using ExpenseTracker.Api.Features.ExpenseSharing;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Savings;

public sealed record CreateSavingsRequest(Guid RequestId, string Name, string Currency, Guid? ConnectionId = null);
public sealed record UpdateSavingsRequest(string Name, string? Icon, string? BalanceLimit, int Version);
public sealed record SavingsEntryRequest(Guid RequestId, string Kind, string Amount, DateOnly Date, string Description);
public sealed record SavingsAccountDto(Guid Id, string Name, string Currency, string Balance, string Added, string Spent, int Version,
    string? Icon, string? BalanceLimit, string Debt);
public sealed record SavingsAccountsDto(IReadOnlyList<SavingsAccountDto> Items, Guid? ConnectionId);
public sealed record SavingsEntryDto(Guid Id, string Kind, string Amount, DateOnly Date, string Description, bool? IsPartner = null);
public sealed record SavingsEntryPage(SavingsAccountDto Account, IReadOnlyList<SavingsEntryDto> Items, int Page, bool HasMore);

public sealed class SavingsService(Database db, TimeProvider clock, Partnerships partnerships)
{
    private const decimal MaxTotal = 999999999999999999999999m;

    private readonly record struct JournalTotals(decimal Added, decimal Spent, decimal Debt)
    {
        public decimal Balance => Added - Spent - Debt;

        public JournalTotals Apply(string kind, decimal amount) => kind switch
        {
            "deposit" or "return" => this with { Added = Added + amount },
            "withdrawal" => this with { Spent = Spent + amount },
            "borrow" => this with { Debt = Debt + amount },
            "repayment" => this with { Debt = Debt - amount },
            _ => throw new ApiError("invalid_savings_kind")
        };
    }

    private IQueryable<SavingsAccount> AccessibleAccounts(User user, Guid? connectionId) =>
        connectionId is { } id
            ? db.SavingsAccounts.Where(x => x.ConnectionId == id)
            : db.SavingsAccounts.Where(x => x.ConnectionId == null && x.UserId == user.Id);

    private IQueryable<SavingsEntry> ActiveEntries() => db.SavingsEntries.Where(entry => !entry.Deleted);

    private async Task<Dictionary<Guid, JournalTotals>> ReadTotals(Guid[] accountIds, CancellationToken ct)
    {
        var groups = await ActiveEntries()
            .Where(entry => accountIds.Contains(entry.AccountId))
            .GroupBy(entry => new { entry.AccountId, entry.Kind })
            .Select(group => new { group.Key.AccountId, group.Key.Kind, Amount = group.Sum(entry => entry.Amount) })
            .ToArrayAsync(ct);
        var totals = new Dictionary<Guid, JournalTotals>();
        foreach (var group in groups)
            totals[group.AccountId] = totals.GetValueOrDefault(group.AccountId).Apply(group.Kind, group.Amount);
        return totals;
    }

    private async Task<JournalTotals> ReadTotals(Guid accountId, CancellationToken ct) =>
        (await ReadTotals([accountId], ct)).GetValueOrDefault(accountId);

    public async Task<SavingsAccountsDto> List(User user, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var connection = await partnerships.FindConnection(user, ct);
        var accounts = await AccessibleAccounts(user, connection?.Id).AsNoTracking().Where(x => !x.Deleted)
            .OrderBy(x => x.Name).ThenBy(x => x.Id).ToArrayAsync(ct);
        var totals = await ReadTotals(accounts.Select(account => account.Id).ToArray(), ct);
        await transaction.CommitAsync(ct);
        return new(accounts.Select(account => View(account, user, totals.GetValueOrDefault(account.Id))).ToArray(), connection?.Id);
    }

    private async Task<SavingsAccount> Find(User user, Guid? connectionId, Guid id, CancellationToken ct) =>
        await AccessibleAccounts(user, connectionId).SingleOrDefaultAsync(x => x.Id == id && !x.Deleted, ct)
            ?? throw new ApiError("not_found", 404);

    public async Task<SavingsEntryPage> Entries(User user, Guid id, int page, CancellationToken ct)
    {
        if (page is < 0 or > 10000) throw new ApiError("invalid_page");
        // Account totals and the page must describe the same committed journal state.
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var connection = await partnerships.FindConnection(user, ct);
        var account = await Find(user, connection?.Id, id, ct);
        var totals = await ReadTotals(id, ct);
        var entries = await ActiveEntries().AsNoTracking().Where(x => x.AccountId == id)
            .OrderByDescending(x => x.Date).ThenByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
            .Skip(page * 20).Take(21).ToArrayAsync(ct);
        await transaction.CommitAsync(ct);
        return new(View(account, user, totals), entries.Take(20).Select(entry => ViewEntry(entry, account, user)).ToArray(), page, entries.Length > 20);
    }

    public async Task<SavingsAccountDto> Create(User user, CreateSavingsRequest input, CancellationToken ct)
    {
        if (input.RequestId == Guid.Empty) throw new ApiError("invalid_request_id");
        var name = Rules.Text(input.Name, 60);
        var (locked, connection) = await partnerships.LockConnection(user, ct);
        await using var transaction = locked;
        var connectionId = connection?.Id;
        var previous = await db.SavingsAccounts.SingleOrDefaultAsync(x => x.Id == input.RequestId, ct);
        if (previous is not null)
        {
            if (previous.UserId != user.Id || previous.ConnectionId != connectionId || previous.Deleted
                || (previous.OriginalName ?? previous.Name) != name
                || (input.ConnectionId is not null && input.ConnectionId != connectionId))
                throw new ApiError("conflict", 409);
            return View(previous, user, await ReadTotals(previous.Id, ct));
        }
        if (input.ConnectionId != connectionId) throw new ApiError("conflict", 409);
        if (await AccessibleAccounts(user, connectionId).CountAsync(x => !x.Deleted, ct) >= 50) throw new ApiError("savings_limit");
        var account = new SavingsAccount
        {
            Id = input.RequestId,
            UserId = user.Id,
            ConnectionId = connectionId,
            Name = name,
            Currency = user.Currency
        };
        db.Add(account);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return View(account, user, default);
    }

    public async Task<SavingsAccountDto> Update(User user, Guid id, UpdateSavingsRequest input, CancellationToken ct)
    {
        var (locked, connection) = await partnerships.LockConnection(user, ct);
        await using var transaction = locked;
        var account = await Find(user, connection?.Id, id, ct);
        var name = Rules.Text(input.Name, 60);
        if (input.Icon is not null && !CategoryIcons.Contains(input.Icon)) throw new ApiError("invalid_icon");
        decimal? limit = input.BalanceLimit is null ? null : Rules.Amount(input.BalanceLimit, DisplayCurrency(account, user));
        var unchanged = account.Name == name && account.Icon == input.Icon && account.BalanceLimit == limit;
        if (input.Version != account.Version && !(unchanged && input.Version > 0 && input.Version == account.Version - 1))
            throw new ApiError("conflict", 409);
        var totals = await ReadTotals(id, ct);
        if (unchanged) return View(account, user, totals);

        if (account.Name != name) account.OriginalName ??= account.Name;
        account.Name = name;
        account.Icon = input.Icon;
        account.BalanceLimit = limit;
        account.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return View(account, user, totals);
    }

    public async Task<SavingsEntryDto> Add(User user, Guid id, SavingsEntryRequest input, CancellationToken ct)
    {
        if (input.RequestId == Guid.Empty) throw new ApiError("invalid_request_id");
        var (locked, connection) = await partnerships.LockConnection(user, ct);
        await using var transaction = locked;
        var account = await Find(user, connection?.Id, id, ct);
        var amount = Rules.Amount(input.Amount, DisplayCurrency(account, user));
        if (input.Kind is not ("deposit" or "withdrawal" or "return" or "borrow" or "repayment"))
            throw new ApiError("invalid_savings_kind");
        if (input.Date == DateOnly.MinValue) throw new ApiError("invalid_date");
        var description = input.Description?.Trim() ?? "";
        if (description.Length > 500) throw new ApiError("invalid_text");
        var previous = await db.SavingsEntries.SingleOrDefaultAsync(x => x.Id == input.RequestId, ct);
        if (previous is not null)
        {
            if (previous.Deleted || previous.UserId != user.Id || previous.AccountId != id || previous.Kind != input.Kind
                || previous.Amount != amount || previous.Date != input.Date || previous.Description != description)
                throw new ApiError("conflict", 409);
            return ViewEntry(previous, account, user);
        }
        if (account.ConnectionId is not null && description.Length == 0 && input.Kind is ("withdrawal" or "borrow"))
            throw new ApiError(input.Kind == "borrow" ? "savings_borrow_title_required" : "savings_withdrawal_title_required");
        var totals = (await ReadTotals(id, ct)).Apply(input.Kind, amount);
        if (totals.Balance < 0) throw new ApiError("insufficient_savings");
        if (totals.Debt < 0) throw new ApiError("savings_repayment_exceeds_debt");
        if (totals.Added > MaxTotal || totals.Spent > MaxTotal || totals.Debt > MaxTotal)
            throw new ApiError("savings_total_limit");
        account.Version++;
        var entry = new SavingsEntry
        {
            Id = input.RequestId,
            UserId = user.Id,
            AccountId = account.Id,
            Kind = input.Kind,
            Amount = amount,
            Date = input.Date,
            Description = description,
            CreatedAt = clock.GetUtcNow()
        };
        db.Add(entry);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return ViewEntry(entry, account, user);
    }

    public async Task Delete(User user, Guid id, int version, CancellationToken ct)
    {
        var (locked, connection) = await partnerships.LockConnection(user, ct);
        await using var transaction = locked;
        var account = await AccessibleAccounts(user, connection?.Id).SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new ApiError("not_found", 404);
        if (account.Deleted && account.Version == version + 1) return;
        if (account.Deleted || account.Version != version) throw new ApiError("conflict", 409);
        account.Deleted = true;
        account.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    public async Task DeleteEntry(User user, Guid id, Guid entryId, CancellationToken ct)
    {
        var (locked, connection) = await partnerships.LockConnection(user, ct);
        await using var transaction = locked;
        var account = await Find(user, connection?.Id, id, ct);
        var entry = await db.SavingsEntries.SingleOrDefaultAsync(x => x.AccountId == id && x.Id == entryId, ct)
            ?? throw new ApiError("not_found", 404);
        if (entry.Deleted) return;

        var totals = (await ReadTotals(id, ct)).Apply(entry.Kind, -entry.Amount);
        if (totals.Balance < 0) throw new ApiError("savings_entry_used");
        if (totals.Debt < 0) throw new ApiError("savings_borrow_repaid");
        account.Version++;
        entry.Deleted = true;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    private static string DisplayCurrency(SavingsAccount account, User user) =>
        account.ConnectionId is null ? user.Currency : account.Currency;

    private static SavingsAccountDto View(SavingsAccount account, User user, JournalTotals totals) => new(account.Id, account.Name,
        DisplayCurrency(account, user), Rules.Money(totals.Balance), Rules.Money(totals.Added), Rules.Money(totals.Spent), account.Version,
        account.Icon, account.BalanceLimit is { } limit ? Rules.Money(limit) : null, Rules.Money(totals.Debt));
    private static SavingsEntryDto ViewEntry(SavingsEntry entry, SavingsAccount account, User user) =>
        new(entry.Id, entry.Kind, Rules.Money(entry.Amount), entry.Date, entry.Description,
            account.ConnectionId is not null ? entry.UserId != user.Id : null);
}
