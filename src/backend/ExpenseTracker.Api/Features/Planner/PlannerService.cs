using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Planner;

public sealed record PlannerInput(string Title, string Notes, string Priority, DateOnly? DueDate, TimeOnly? DueTime, bool Notify, int Version);
public sealed record PlannerCompletion(bool Done, int Version);
public sealed record PlannerItemDto(Guid Id, string Title, string Notes, string Priority, DateOnly? DueDate,
    TimeOnly? DueTime, bool Notify, string? NoticeState, string Status, int Version);
public sealed record PlannerCounts(int Today, int Overdue, int Done);
public sealed record PlannerDto(DateOnly Today, IReadOnlyList<PlannerItemDto> Items, PlannerCounts Counts, bool HasMore);

public sealed class PlannerService(Database db, TimeProvider clock)
{
    internal static readonly string[] Priorities = ["low", "normal", "high"];
    private const int PageSize = 30;

    public async Task<PlannerDto> List(User user, string? scope, string? search, int page, CancellationToken ct)
    {
        if (page is < 0 or > int.MaxValue / PageSize || search?.Length > 120) throw new ApiError("invalid_request");
        var now = clock.GetUtcNow();
        var zone = TimeZoneInfo.FindSystemTimeZoneById(user.TimeZone);
        var today = Rules.Today(user, now);
        var midnight = today.AddDays(1).ToDateTime(TimeOnly.MinValue);
        while (zone.IsInvalidTime(midnight)) midnight = midnight.AddMinutes(1);
        var offset = zone.IsAmbiguousTime(midnight) ? zone.GetAmbiguousTimeOffsets(midnight).Max() : zone.GetUtcOffset(midnight);
        var tomorrow = new DateTimeOffset(midnight, offset).ToUniversalTime();

        var owned = db.PlannerItems.AsNoTracking().Where(x => x.UserId == user.Id && !x.Deleted);
        var counts = await owned.GroupBy(_ => 1).Select(items => new PlannerCounts(
            items.Count(x => x.CompletedAt == null && x.DueAt > now && x.DueAt < tomorrow),
            items.Count(x => x.CompletedAt == null && x.DueAt <= now),
            items.Count(x => x.CompletedAt != null))).SingleOrDefaultAsync(ct) ?? new(0, 0, 0);

        var filtered = scope switch
        {
            "today" => owned.Where(x => x.CompletedAt == null && x.DueAt < tomorrow),
            "active" => owned.Where(x => x.CompletedAt == null),
            "overdue" => owned.Where(x => x.CompletedAt == null && x.DueAt <= now),
            "done" => owned.Where(x => x.CompletedAt != null),
            null or "everything" => owned,
            _ => throw new ApiError("invalid_request"),
        };
        if (!string.IsNullOrWhiteSpace(search))
        {
            var escaped = search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            var pattern = $"%{escaped}%";
            // Translate the same case-insensitive search for every page, including completed tasks.
            filtered = filtered.Where(x => EF.Functions.ILike(x.Title, pattern) || EF.Functions.ILike(x.Notes, pattern));
        }
        var items = await filtered.OrderBy(x => x.CompletedAt != null)
            .ThenByDescending(x => x.CompletedAt).ThenBy(x => x.DueAt == null).ThenBy(x => x.DueAt)
            .ThenByDescending(x => x.Priority == "high").ThenBy(x => x.Priority == "low")
            .ThenByDescending(x => x.CreatedAt).ThenBy(x => x.Id).Skip(page * PageSize).Take(PageSize + 1).ToListAsync(ct);
        return new(today, items.Take(PageSize).Select(x => View(x, zone, now, today)).ToArray(), counts, items.Count > PageSize);
    }

    public async Task<PlannerItemDto> Get(User user, Guid id, CancellationToken ct)
    {
        var item = await Find(user, id, ct);
        if (item is null || item.Deleted) throw new ApiError("not_found", 404);
        var now = clock.GetUtcNow();
        return View(item, TimeZoneInfo.FindSystemTimeZoneById(user.TimeZone), now, Rules.Today(user, now));
    }

    public async Task<PlannerItemDto> Save(User user, Guid id, PlannerInput input, CancellationToken ct)
    {
        if (id == Guid.Empty || input.Version < 0) throw new ApiError("invalid_request_id");
        await using var transaction = await db.LockUser(user, ct);
        var item = await Find(user, id, ct);
        var now = clock.GetUtcNow();
        var zone = TimeZoneInfo.FindSystemTimeZoneById(user.TimeZone);
        var today = Rules.Today(user, now);
        if (item?.Deleted == true) throw new ApiError("not_found", 404);

        var title = Rules.Text(input.Title, 120);
        var notes = input.Notes?.Trim() ?? "";
        if (notes.Length > 1000) throw new ApiError("invalid_notes");
        if (!Priorities.Contains(input.Priority)) throw new ApiError("invalid_priority");
        var due = Deadline(input.DueDate, input.DueTime, zone, item?.DueAt);
        var notify = due is not null && input.Notify;

        // A replay of the same versioned write returns the stored result.
        if (item is not null && item.Version == input.Version + 1
            && item.Title == title && item.Notes == notes && item.Priority == input.Priority && item.DueAt == due && item.Notify == notify)
            return View(item, zone, now, today);
        if (item is null)
        {
            if (input.Version != 0) throw new ApiError("not_found", 404);
            item = new() { Id = id, UserId = user.Id, CreatedAt = now };
            db.PlannerItems.Add(item);
        }
        else
        {
            if (item.Version != input.Version) throw new ApiError("conflict", 409);
            item.Version++;
        }
        if (item.DueAt != due)
        {
            item.NoticeAttempt = null;
            item.NoticeState = null;
            item.NoticeAfter = due;
            if (input.Version > 0)
            {
                var tracked = db.Entry(item);
                tracked.Property(x => x.NoticeAttempt).IsModified = true;
                tracked.Property(x => x.NoticeState).IsModified = true;
                tracked.Property(x => x.NoticeAfter).IsModified = true;
            }
        }

        item.Title = title;
        item.Notes = notes;
        item.Priority = input.Priority;
        item.DueAt = due;
        item.Notify = notify;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return View(item, zone, now, today);
    }

    public async Task<PlannerItemDto> Complete(User user, Guid id, PlannerCompletion input, CancellationToken ct)
    {
        await using var transaction = await db.LockUser(user, ct);
        var item = await Find(user, id, ct);
        if (item is null || item.Deleted) throw new ApiError("not_found", 404);
        var now = clock.GetUtcNow();
        var zone = TimeZoneInfo.FindSystemTimeZoneById(user.TimeZone);
        var today = Rules.Today(user, now);
        if (item.Version == input.Version + 1 && (item.CompletedAt is not null) == input.Done)
            return View(item, zone, now, today);
        if (item.Version != input.Version) throw new ApiError("conflict", 409);
        if ((item.CompletedAt is not null) != input.Done)
        {
            item.CompletedAt = input.Done ? now : null;
            item.Version++;
            await db.SaveChangesAsync(ct);
        }
        await transaction.CommitAsync(ct);
        return View(item, zone, now, today);
    }

    public async Task Delete(User user, Guid id, int version, CancellationToken ct)
    {
        await using var transaction = await db.LockUser(user, ct);
        var item = await Find(user, id, ct);
        if (item is null) throw new ApiError("not_found", 404);
        if (item.Deleted && item.Version == version + 1) return;
        if (item.Deleted) throw new ApiError("not_found", 404);
        if (item.Version != version) throw new ApiError("conflict", 409);
        // Keep the ID reserved for a replay and remove the private content.
        item.Deleted = true;
        item.Title = "";
        item.Notes = "";
        item.Notify = false;
        item.DueAt = null;
        item.NoticeAttempt = null;
        item.NoticeAfter = null;
        item.NoticeState = null;
        item.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    private Task<PlannerItem?> Find(User user, Guid id, CancellationToken ct) =>
        db.PlannerItems.SingleOrDefaultAsync(x => x.UserId == user.Id && x.Id == id, ct);

    internal static DateTimeOffset? Deadline(DateOnly? date, TimeOnly? time, TimeZoneInfo zone, DateTimeOffset? previous = null)
    {
        if (date is null && time is null) return null;
        if (date is null || time is null || date.Value.Year is < 1900 or > 9998) throw new ApiError("invalid_deadline");
        var local = date.Value.ToDateTime(time.Value);
        if (previous is { } due && TimeZoneInfo.ConvertTime(due, zone).DateTime == local) return due;
        if (zone.IsInvalidTime(local) || zone.IsAmbiguousTime(local)) throw new ApiError("ambiguous_deadline");
        return new DateTimeOffset(local, zone.GetUtcOffset(local)).ToUniversalTime();
    }

    private static PlannerItemDto View(PlannerItem item, TimeZoneInfo zone, DateTimeOffset now, DateOnly today)
    {
        var local = item.DueAt is { } due ? TimeZoneInfo.ConvertTime(due, zone).DateTime : (DateTime?)null;
        DateOnly? date = local is { } value ? DateOnly.FromDateTime(value) : null;
        var status = item.CompletedAt is not null ? "done"
            : item.DueAt <= now ? "overdue"
            : date == today ? "today"
            : date is not null ? "upcoming"
            : "unscheduled";
        return new(item.Id, item.Title, item.Notes, item.Priority, date,
            local is { } time ? TimeOnly.FromDateTime(time) : null, item.Notify, item.NoticeState, status, item.Version);
    }
}
