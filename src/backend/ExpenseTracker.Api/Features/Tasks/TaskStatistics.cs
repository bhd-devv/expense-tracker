using System.Data;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Tasks;

public sealed record TaskStatisticsDto(DateOnly From, DateOnly To, int Scheduled, int Completed, int CurrentStreak,
    int BestStreak, IReadOnlyList<TaskStatisticsOption> Tasks, IReadOnlyList<TaskStatisticsBucket> History,
    IReadOnlyList<TaskStatisticsWeekday> Weekdays);
public sealed record TaskStatisticsOption(Guid Id, string Name);
public sealed record TaskStatisticsBucket(DateOnly From, DateOnly To, int Scheduled, int Completed);
public sealed record TaskStatisticsWeekday(int Day, int Scheduled, int Completed);

public sealed partial class TaskService
{
    public async Task<TaskStatisticsDto> Statistics(User user, int days, Guid? taskId, CancellationToken ct)
    {
        if (days is not (0 or 7 or 30 or 90)) throw new ApiError("invalid_task_statistics_period");

        var today = Rules.Today(user, clock);
        // Definitions and completion marks must describe the same committed snapshot.
        await using var snapshot = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var options = await db.RecurringTasks.AsNoTracking()
            .Where(task => task.UserId == user.Id && !task.Deleted)
            .OrderBy(task => task.CreatedAt).ThenBy(task => task.Id)
            .Select(task => new { task.Id, task.Name, task.StartDate, task.IntervalDays })
            .ToArrayAsync(ct);
        var selected = options.Where(task => taskId is null || task.Id == taskId).ToArray();
        if (taskId is not null && selected.Length == 0) throw new ApiError("not_found", 404);

        var firstDay = days == 0
            ? selected.Select(task => task.StartDate.DayNumber).Append(today.DayNumber).Min()
            : Math.Max(0, today.DayNumber - days + 1);
        var length = today.DayNumber - firstDay + 1;
        // Keep recent history daily and aggregate longer histories into at most 30 columns.
        var bucketDays = days == 90 ? 7 : (length + 29) / 30;
        var history = Enumerable.Range(0, (length + bucketDays - 1) / bucketDays)
            .Select(index =>
            {
                var from = firstDay + index * bucketDays;
                var to = Math.Min(today.DayNumber, from + bucketDays - 1);
                return new TaskStatisticsBucket(DateOnly.FromDayNumber(from), DateOnly.FromDayNumber(to), 0, 0);
            }).ToArray();
        var weekdays = Enumerable.Range(0, 7).Select(day => new TaskStatisticsWeekday(day, 0, 0)).ToArray();
        var streaks = new Dictionary<Guid, StatisticsStreak>();
        foreach (var task in selected)
        {
            var first = FirstOccurrence(task.StartDate.DayNumber, task.IntervalDays, firstDay);
            if (first > today.DayNumber) continue;
            var scheduled = Occurrences(first, task.IntervalDays, today.DayNumber);
            var last = first + (scheduled - 1) * task.IntervalDays;
            streaks.Add(task.Id, new(task.StartDate, task.IntervalDays, last));

            for (var index = (first - firstDay) / bucketDays; index < history.Length; index++)
            {
                var bucket = history[index];
                var due = FirstOccurrence(first, task.IntervalDays, bucket.From.DayNumber);
                history[index] = bucket with { Scheduled = bucket.Scheduled + Occurrences(due, task.IntervalDays, bucket.To.DayNumber) };
            }
            // Every seven occurrences repeat the same weekday, including weekly schedules.
            for (var offset = 0; offset < Math.Min(scheduled, 7); offset++)
            {
                var day = Weekday(DateOnly.FromDayNumber(first + offset * task.IntervalDays));
                var count = Occurrences(offset, 7, scheduled - 1);
                weekdays[day] = weekdays[day] with { Scheduled = weekdays[day].Scheduled + count };
            }
        }

        if (streaks.Count > 0)
        {
            var ids = streaks.Keys.ToArray();
            var from = DateOnly.FromDayNumber(firstDay);
            var marks = db.TaskCompletions.AsNoTracking()
                .Where(mark => mark.UserId == user.Id && mark.Date >= from && mark.Date <= today && ids.Contains(mark.TaskId))
                .OrderBy(mark => mark.Date)
                .Select(mark => new { mark.TaskId, mark.Date });
            await foreach (var mark in marks.AsAsyncEnumerable().WithCancellation(ct))
            {
                var streak = streaks[mark.TaskId];
                if (!IsDue(streak.Start, streak.Interval, mark.Date)) continue;
                streak.Add(mark.Date.DayNumber);
                var index = (mark.Date.DayNumber - firstDay) / bucketDays;
                history[index] = history[index] with { Completed = history[index].Completed + 1 };
                var day = Weekday(mark.Date);
                weekdays[day] = weekdays[day] with { Completed = weekdays[day].Completed + 1 };
            }
        }
        await snapshot.CommitAsync(ct);

        return new(DateOnly.FromDayNumber(firstDay), today, history.Sum(bucket => bucket.Scheduled),
            history.Sum(bucket => bucket.Completed),
            streaks.Values.Select(streak => streak.Current(today.DayNumber)).DefaultIfEmpty().Max(),
            streaks.Values.Select(streak => streak.Best).DefaultIfEmpty().Max(),
            options.Select(task => new TaskStatisticsOption(task.Id, task.Name)).ToArray(), history, weekdays);
    }

    private static int FirstOccurrence(int start, int interval, int from) =>
        from <= start ? start : start + (from - start + interval - 1) / interval * interval;

    private static int Occurrences(int first, int interval, int last) =>
        first > last ? 0 : 1 + (last - first) / interval;

    private static int Weekday(DateOnly day) => ((int)day.DayOfWeek + 6) % 7;

    private sealed class StatisticsStreak(DateOnly start, int interval, int lastScheduled)
    {
        private int? lastCompleted;
        private int run;
        public DateOnly Start => start;
        public int Interval => interval;
        public int Best { get; private set; }

        public void Add(int day)
        {
            run = lastCompleted == day - interval ? run + 1 : 1;
            lastCompleted = day;
            Best = Math.Max(Best, run);
        }

        public int Current(int today)
        {
            // An occurrence still due today can be completed until the user's day ends.
            return lastCompleted == lastScheduled || (lastScheduled == today && lastCompleted == today - interval) ? run : 0;
        }
    }
}
