using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using ExpenseTracker.Api.Features.Reports;
using ExpenseTracker.Api.Features.ExpenseSharing;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Expenses;

public sealed record ExpenseInput(string Amount, string Currency, Guid CategoryId, string Description, DateOnly Date, int Version);
public sealed record ExpenseDto(Guid Id, string Amount, string Currency, string Description, DateOnly Date,
    Guid CategoryId, string Source, int Version, bool IsPartner = false);
public sealed record ExpensePage(IReadOnlyList<ExpenseDto> Items, int Page, bool HasMore);
public sealed record DraftDto(Guid Id, string Status, string? Amount, string Currency, string Description, string Transcript,
    DateOnly Date, Guid? CategoryId, string? ErrorCode, int Version, Guid? ExpenseId, string InputKind = "text");
public sealed record CreateDraftRequest(Guid RequestId, string Text, string? Mode = null);
public sealed record VersionRequest(int Version);
public sealed record DraftEditRequest(string? Amount, string Currency, string Description, Guid? CategoryId, DateOnly Date, int Version);

public sealed class ExpenseService(Database db, TimeProvider clock, OpenRouter ai, Partnerships partnerships, ILogger<ExpenseService>? logger = null)
{
    public static ExpenseDto View(Expense x, User user, bool isPartner = false) => new(x.Id, Rules.Money(x.Amount), user.Currency, x.Description, x.Date,
        x.CategoryId, x.Source, x.Version, isPartner);

    public static DraftDto ViewDraft(Draft x, User user) => new(
        x.Id, x.Status, x.Amount is { } amount ? Rules.Money(amount) : null, user.Currency, x.Description,
        x.Transcript, x.Date, x.CategoryId, x.ErrorCode, x.Version, x.ExpenseId, x.InputKind);

    public async Task<ExpensePage> List(User user, DateOnly? from, DateOnly? to, Guid? categoryId, int page, CancellationToken ct,
        FinanceSharingFilter? sharing = null, DateOnly? today = null)
    {
        if (page is < 0 or > 100000 || from > to) throw new ApiError("invalid_filter");
        var query = Filter(user.Id, today ?? Rules.Today(user, clock), from, to, categoryId, sharing);
        var items = await query.OrderByDescending(x => x.Date).ThenByDescending(x => x.CreatedAt).ThenBy(x => x.Id)
            .Skip(page * 20).Take(21).ToListAsync(ct);
        return new(items.Take(20).Select(x => sharing is not null && x.UserId == sharing.Partner.Id
            ? View(x, sharing.Partner, true)
            : View(x, user)).ToArray(), page, items.Count > 20);
    }

    private IQueryable<Expense> Filter(Guid userId, DateOnly today, DateOnly? from, DateOnly? to, Guid? categoryId, FinanceSharingFilter? sharing)
    {
        var (monthFrom, monthTo) = Rules.MonthBounds(today);
        var expenses = db.Expenses.AsNoTracking().Where(x => !x.Deleted && x.Date >= monthFrom && x.Date <= monthTo
            && (from == null || x.Date >= from) && (to == null || x.Date <= to) && (categoryId == null || x.CategoryId == categoryId));
        if (sharing is null) return expenses.Where(x => x.UserId == userId);

        var partnerId = sharing.Partner.Id;
        var includeOwn = sharing.IncludeOwn;
        var activeConnectionId = sharing.Connection.Id;
        var visibleCategories = db.Categories.Where(x => !x.Deleted && (x.ConnectionId == null || x.ConnectionId == activeConnectionId)).Select(x => x.Id);
        return expenses.Where(x => (includeOwn && x.UserId == userId)
            || (x.UserId == partnerId && visibleCategories.Contains(x.CategoryId)));
    }

    public async Task<ReportDto> Report(User user, DateOnly? from, DateOnly? to, Guid? categoryId, CancellationToken ct,
        FinanceSharingFilter? sharing = null, DateOnly? today = null)
    {
        if (from > to) throw new ApiError("invalid_filter");
        var rows = await Filter(user.Id, today ?? Rules.Today(user, clock), from, to, categoryId, sharing)
            .GroupBy(x => new { x.UserId, x.CategoryId })
            .Select(g => new { g.Key.UserId, g.Key.CategoryId, Amount = g.Sum(x => x.Amount), Count = g.Count() }).ToListAsync(ct);
        var projected = rows.Select(x => sharing is not null && x.UserId == sharing.Partner.Id
            ? (Currency: sharing.Partner.Currency, x.CategoryId, x.Amount, x.Count)
            : (Currency: user.Currency, x.CategoryId, x.Amount, x.Count));
        var grouped = projected.GroupBy(x => x.Currency)
            .OrderBy(group => group.Key != user.Currency).ThenBy(group => group.Key).ToArray();
        return new(grouped.Select(g => new ReportTotal(g.Key, Rules.Money(g.Sum(x => x.Amount)), g.Sum(x => x.Count))).ToArray(),
            grouped.SelectMany(g => g.GroupBy(x => x.CategoryId)
                .Select(category => new { category.Key, Amount = category.Sum(x => x.Amount), Count = category.Sum(x => x.Count) })
                .OrderByDescending(x => x.Amount)
                .Select(x => new ReportRow(g.Key, x.Key, Rules.Money(x.Amount), x.Count))).ToArray());
    }

    public async Task<Expense> Find(User user, Guid id, CancellationToken ct) =>
        await db.Expenses.SingleOrDefaultAsync(x => x.UserId == user.Id && x.Id == id && !x.Deleted, ct) ?? throw new ApiError("not_found", 404);

    public async Task<Draft> FindDraft(User user, Guid id, CancellationToken ct) =>
        await db.Drafts.SingleOrDefaultAsync(x => x.UserId == user.Id && x.Id == id, ct) ?? throw new ApiError("not_found", 404);

    public async Task<DraftDto> Create(User user, Guid requestId, string text, string source, byte[]? audio, CancellationToken ct, string? mode = null)
    {
        if (requestId == Guid.Empty) throw new ApiError("invalid_request_id");
        mode ??= user.InputMode;
        if (mode is not ("ai" or "manual") || (mode == "manual" && audio is not null)) throw new ApiError("invalid_input_mode");
        var manual = mode == "manual";
        if (audio is null) text = manual && string.IsNullOrWhiteSpace(text) ? "" : Rules.Text(text, manual ? 500 : 2000);
        var fingerprint = Convert.ToHexStringLower(SHA256.HashData(audio ?? Encoding.UTF8.GetBytes(text)));
        var inputHash = manual ? $"manual:{fingerprint}" : fingerprint;
        Draft draft;
        await using (var transaction = await db.Database.BeginTransactionAsync(ct))
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock({user.TelegramId})", ct);
            var existing = await db.Drafts.SingleOrDefaultAsync(x => x.UserId == user.Id && x.RequestId == requestId, ct);
            if (existing is not null)
            {
                if (existing.InputHash != inputHash) throw new ApiError("idempotency_conflict", 409);
                logger?.LogInformation("Draft creation replayed draftId={DraftId} userId={UserId}", existing.Id, user.Id);
                return ViewDraft(existing, user);
            }
            draft = new Draft
            {
                UserId = user.Id,
                RequestId = requestId,
                InputHash = inputHash,
                Currency = user.Currency,
                Date = Rules.Today(user, clock),
                Transcript = manual ? "" : text,
                Source = source,
                InputKind = manual ? "manual" : audio is null ? "text" : "voice",
                Status = manual ? "ready" : "processing",
                Description = manual ? text : "",
                ExpiresAt = clock.GetUtcNow().AddMinutes(30)
            };
            db.Drafts.Add(draft);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        logger?.LogInformation("Draft created draftId={DraftId} userId={UserId} source={Source} inputKind={InputKind}",
            draft.Id, user.Id, source, draft.InputKind);
        if (manual) return ViewDraft(draft, user);
        try
        {
            if (!user.AiConsent) throw new ApiError("ai_consent_required");
            var categories = await WritableCategories(user).Where(x => !x.Archived).ToArrayAsync(ct);
            var currency = draft.Currency;
            var result = await ai.Parse(text, audio, categories, currency, draft.Date, ct);
            draft.Currency = currency;
            draft.Transcript = audio is null ? text : Rules.Text(result.Transcript, 2000);
            draft.Description = string.IsNullOrWhiteSpace(result.Description) ? draft.Transcript : Rules.Text(result.Description);
            draft.Amount = result.Amount is null ? null : Rules.Amount(result.Amount, currency);
            draft.CategoryId = result.CategoryId is { } categoryId && Guid.TryParse(categoryId, out var category) ? category : null;
            var unclearDate = result.DateNeedsClarification;
            if (result.Date is not null)
            {
                if (!DateOnly.TryParseExact(result.Date, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture,
                    System.Globalization.DateTimeStyles.None, out var date) || date == default) unclearDate = true;
                else draft.Date = date;
            }
            // An unresolved explicit date must not silently fall back to today at confirmation.
            if (unclearDate) draft.Date = default;
            draft.Status = "ready";
            draft.ErrorCode = unclearDate ? "date_needs_clarification"
                : draft.Amount is null || draft.CategoryId is null ? "needs_clarification" : null;
        }
        catch (Exception error) when (error is ApiError or HttpRequestException or JsonException or TaskCanceledException)
        {
            draft.Status = "failed";
            draft.ErrorCode = error is ApiError apiError ? apiError.Code : "ai_unavailable";
            logger?.LogWarning("Draft processing failed draftId={DraftId} code={Code} failure={Failure}",
                draft.Id, draft.ErrorCode, JsonSerializer.Serialize(SafeError.Describe(error)));
        }
        await using var resultTransaction = await db.LockUser(user, ct);
        if (draft.CategoryId is { } suggested
            && !await WritableCategories(user).AnyAsync(x => x.Id == suggested && !x.Archived, ct))
        {
            draft.CategoryId = null;
            draft.ErrorCode ??= "needs_clarification";
        }
        draft.Version++;
        try
        {
            await db.SaveChangesAsync(ct);
            await resultTransaction.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            logger?.LogWarning("Draft processing result superseded draftId={DraftId}", draft.Id);
            db.Entry(draft).State = EntityState.Detached;
        }
        logger?.LogInformation("Draft processing finished draftId={DraftId}", draft.Id);
        return ViewDraft(await FindDraft(user, draft.Id, ct), user);
    }

    public async Task<ExpenseDto> Confirm(User user, Guid id, ExpenseInput input, CancellationToken ct)
    {
        await using var transaction = await db.LockUser(user, ct);
        var draft = await db.Drafts.FromSqlInterpolated($"SELECT * FROM \"Drafts\" WHERE \"Id\" = {id} AND \"UserId\" = {user.Id} FOR UPDATE")
            .SingleOrDefaultAsync(ct) ?? throw new ApiError("not_found", 404);
        if (draft.ExpenseId is { } savedId)
        {
            var saved = await Find(user, savedId, ct);
            if (Rules.Amount(input.Amount, user.Currency) != saved.Amount || input.CategoryId != saved.CategoryId
                || Rules.Text(input.Description) != saved.Description || input.Date != saved.Date)
                throw new ApiError("idempotency_conflict", 409);
            logger?.LogInformation("Expense confirmation replayed expenseId={ExpenseId} userId={UserId}", saved.Id, user.Id);
            return View(saved, user);
        }
        if (draft.Status is "cancelled" or "processing" || draft.ExpiresAt <= clock.GetUtcNow()) throw new ApiError("draft_expired", 409);
        if (input.Version != draft.Version) throw new ApiError("conflict", 409);
        var expense = new Expense { Id = id, UserId = user.Id, Source = draft.Source };
        await Apply(user, expense, input, ct);
        db.Expenses.Add(expense);
        draft.ExpenseId = expense.Id;
        draft.Status = "saved";
        ClearContent(draft);
        draft.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        logger?.LogInformation("Expense saved expenseId={ExpenseId} userId={UserId} source={Source}", expense.Id, user.Id, draft.Source);
        return View(expense, user);
    }

    private IQueryable<Category> WritableCategories(User user)
    {
        var activeConnection = partnerships.ActiveConnection(user.Id);
        return db.Categories.Where(x => !x.Deleted && (x.ConnectionId == null
            ? x.UserId == user.Id : activeConnection.Contains(x.ConnectionId.Value)));
    }

    internal async Task Apply(User user, Expense expense, ExpenseInput input, CancellationToken ct)
    {
        if (expense.CategoryId == Guid.Empty || expense.CategoryId != input.CategoryId)
        {
            var category = await WritableCategories(user).SingleOrDefaultAsync(x => x.Id == input.CategoryId, ct)
                ?? throw new ApiError("invalid_category");
            if (category.Archived) throw new ApiError("archived_reference");
        }
        expense.Amount = Rules.Amount(input.Amount, user.Currency);
        expense.Currency = user.Currency;
        expense.CategoryId = input.CategoryId;
        expense.Description = Rules.Text(input.Description);
        if (input.Date == default) throw new ApiError("invalid_date");
        expense.Date = input.Date;
    }

    public async Task<ExpenseDto> Edit(User user, Guid id, ExpenseInput input, CancellationToken ct)
    {
        await using var transaction = await db.LockUser(user, ct);
        var expense = await Find(user, id, ct);
        if (input.Version != expense.Version) throw new ApiError("conflict", 409);
        await Apply(user, expense, input, ct);
        expense.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        logger?.LogInformation("Expense edited expenseId={ExpenseId} userId={UserId} version={Version}", expense.Id, user.Id, expense.Version);
        return View(expense, user);
    }

    public async Task Delete(User user, Guid id, int version, CancellationToken ct)
    {
        await using var transaction = await db.LockUser(user, ct);
        var expense = await db.Expenses.SingleOrDefaultAsync(x => x.UserId == user.Id && x.Id == id, ct)
            ?? throw new ApiError("not_found", 404);
        if (expense.Deleted && expense.Version == version + 1) return;
        if (expense.Deleted || expense.Version != version) throw new ApiError("conflict", 409);
        expense.Deleted = true;
        expense.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        logger?.LogInformation("Expense deleted expenseId={ExpenseId} userId={UserId}", id, user.Id);
    }

    private static void ClearContent(Draft draft)
    {
        draft.Transcript = "";
        draft.Description = "";
        draft.Amount = null;
        draft.CategoryId = null;
    }

    public async Task<DraftDto> EditDraft(User user, Guid id, DraftEditRequest input, CancellationToken ct)
    {
        await using var transaction = await db.LockUser(user, ct);
        var draft = await FindDraft(user, id, ct);
        if (draft.Status is "cancelled" or "saved" or "processing" || draft.ExpiresAt <= clock.GetUtcNow()) throw new ApiError("draft_expired", 409);
        if (input.Version != draft.Version) throw new ApiError("conflict", 409);
        if (input.CategoryId is { } categoryId && !await WritableCategories(user).AnyAsync(x => x.Id == categoryId && !x.Archived, ct)) throw new ApiError("invalid_category");
        draft.Currency = user.Currency;
        draft.Amount = string.IsNullOrWhiteSpace(input.Amount) ? null : Rules.Amount(input.Amount, user.Currency);
        draft.Description = string.IsNullOrEmpty(input.Description) ? "" : Rules.Text(input.Description);
        if (input.Date == default) throw new ApiError("invalid_date");
        draft.Date = input.Date;
        draft.CategoryId = input.CategoryId;
        if (draft.ErrorCode == "date_needs_clarification") draft.ErrorCode = null;
        draft.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        logger?.LogInformation("Draft edited draftId={DraftId} userId={UserId} version={Version}", draft.Id, user.Id, draft.Version);
        return ViewDraft(draft, user);
    }

    public async Task<DraftDto> Cancel(User user, Guid id, int version, CancellationToken ct)
    {
        await using var transaction = await db.LockUser(user, ct);
        var draft = await FindDraft(user, id, ct);
        if (draft.ExpenseId is not null) throw new ApiError("already_saved", 409);
        if (draft.Status == "cancelled") return ViewDraft(draft, user);
        if (draft.Version != version) throw new ApiError("conflict", 409);
        draft.Status = "cancelled";
        ClearContent(draft);
        draft.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        logger?.LogInformation("Draft cancelled draftId={DraftId} userId={UserId}", draft.Id, user.Id);
        return ViewDraft(draft, user);
    }
}
