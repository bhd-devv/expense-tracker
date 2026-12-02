using System.Net;
using System.Net.Http.Json;
using ExpenseTracker.Api.Features.Tasks;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
    [PostgresFact]
    public async Task TaskStatisticsCountScheduledOccurrencesAndReflectEdits()
    {
        var clock = new Clock { Now = DateTimeOffset.UtcNow };
        await using var factory = await Factory(services => services.AddSingleton<TimeProvider>(clock));
        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var browser = await Browser(factory, telegramId, clock.Now);
        using var stranger = await Browser(factory, telegramId + 1, clock.Now);
        using var anonymous = factory.CreateClient();

        const string endpoint = "/api/tasks/statistics";
        var day = await browser.GetFromJsonAsync<TaskListDto>("/api/tasks") ?? throw new InvalidOperationException();
        var today = day.Today;
        var weekly = await Create("Weekly", 7, -21);
        var alternate = await Create("Every other day", 2, -12);
        var future = await Create("Starts tomorrow", 1, 1);
        await Mark(weekly, -14, -7);
        var alternateVersion = await Mark(alternate, -12, -10, -6, -4, -2);

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(endpoint)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync(endpoint + $"?taskId={weekly.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await browser.GetAsync(endpoint + "?days=365")).StatusCode);

        var all = await Read("?days=0");
        Assert.Equal(today.AddDays(-21), all.From);
        Assert.Equal(today, all.To);
        Assert.Equal((11, 7, 3, 3), (all.Scheduled, all.Completed, all.CurrentStreak, all.BestStreak));
        Assert.Equal((11, 7), (all.Weekdays.Sum(point => point.Scheduled), all.Weekdays.Sum(point => point.Completed)));
        Assert.Equal((11, 7), (all.History.Sum(point => point.Scheduled), all.History.Sum(point => point.Completed)));

        var week = await Read($"?days=7&taskId={alternate.Id}");
        Assert.Equal((4, 3, 3, 3), (week.Scheduled, week.Completed, week.CurrentStreak, week.BestStreak));
        Assert.Equal(7, week.History.Count);
        Assert.Equal(0, (await Read($"?days=0&taskId={future.Id}")).Scheduled);
        var quarter = await Read("?days=90");
        Assert.Equal(13, quarter.History.Count);
        Assert.Equal(today.AddDays(-89), quarter.History[0].From);
        Assert.Equal(today, quarter.History[^1].To);

        (await browser.PutAsJsonAsync($"/api/tasks/{alternate.Id}/completion",
            new TaskCompletionRequest(today.AddDays(-4), false, alternateVersion))).EnsureSuccessStatusCode();
        var afterUnmark = await Read($"?days=7&taskId={alternate.Id}");
        Assert.Equal((4, 2, 1, 1), (afterUnmark.Scheduled, afterUnmark.Completed, afterUnmark.CurrentStreak, afterUnmark.BestStreak));

        (await browser.DeleteAsync($"/api/tasks/{weekly.Id}?version={weekly.Version + 2}")).EnsureSuccessStatusCode();
        var afterDelete = await Read("?days=0");
        Assert.DoesNotContain(afterDelete.Tasks, option => option.Id == weekly.Id);
        Assert.Equal((7, 4), (afterDelete.Scheduled, afterDelete.Completed));
        Assert.Equal(HttpStatusCode.NotFound, (await browser.GetAsync(endpoint + $"?taskId={weekly.Id}")).StatusCode);

        async Task<RecurringTaskDto> Create(string name, int interval, int offset)
        {
            var response = await browser.PostAsJsonAsync("/api/tasks",
                new CreateTaskRequest(Guid.NewGuid(), name, interval, today.AddDays(offset)));
            response.EnsureSuccessStatusCode();
            return await response.Content.ReadFromJsonAsync<RecurringTaskDto>() ?? throw new InvalidOperationException();
        }

        async Task<int> Mark(RecurringTaskDto task, params int[] offsets)
        {
            var version = task.Version;
            foreach (var offset in offsets)
            {
                (await browser.PutAsJsonAsync($"/api/tasks/{task.Id}/completion",
                    new TaskCompletionRequest(today.AddDays(offset), true, version))).EnsureSuccessStatusCode();
                version++;
            }
            return version;
        }

        async Task<TaskStatisticsDto> Read(string query) =>
            await browser.GetFromJsonAsync<TaskStatisticsDto>(endpoint + query) ?? throw new InvalidOperationException();
    }
}
