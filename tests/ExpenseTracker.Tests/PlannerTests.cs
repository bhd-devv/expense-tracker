using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ExpenseTracker.Api.Features.Planner;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
    [PostgresFact]
    public async Task PlannerWritesArePrivateVersionedAndReplaySafe()
    {
        await using var factory = await Factory();
        var id = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var owner = await Browser(factory, id);
        using var stranger = await Browser(factory, id + 1);
        var key = Guid.NewGuid();
        var url = $"/api/planner/{key}";
        var input = new PlannerInput("Перевірити пошту", "Приватна нотатка", "high", null, null, false, 0);
        using var created = await owner.PutAsJsonAsync(url, input);
        created.EnsureSuccessStatusCode();
        var item = Assert.IsType<PlannerItemDto>(await created.Content.ReadFromJsonAsync<PlannerItemDto>());
        Assert.Equal("unscheduled", item.Status);
        Assert.Equal(1, item.Version);
        using var replay = await owner.PutAsJsonAsync(url, input);
        Assert.Equal(item, await replay.Content.ReadFromJsonAsync<PlannerItemDto>());
        using var stale = await owner.PutAsJsonAsync(url, input with { Title = "Інша справа" });
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        using var foreign = await stranger.PutAsJsonAsync(url, input with { Version = 1 });
        Assert.Equal(HttpStatusCode.NotFound, foreign.StatusCode);
        Assert.Empty((await stranger.GetFromJsonAsync<PlannerDto>("/api/planner"))!.Items);

        using var completion = await owner.PutAsJsonAsync(url + "/completion", new PlannerCompletion(true, item.Version));
        completion.EnsureSuccessStatusCode();
        var completed = Assert.IsType<PlannerItemDto>(await completion.Content.ReadFromJsonAsync<PlannerItemDto>());
        Assert.Equal("done", completed.Status);
        using var deleted = await owner.DeleteAsync($"{url}?version={completed.Version}");
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        using var replayDelete = await owner.DeleteAsync($"{url}?version={completed.Version}");
        Assert.Equal(HttpStatusCode.NoContent, replayDelete.StatusCode);
        using var retired = await owner.PutAsJsonAsync(url, input);
        Assert.Equal(HttpStatusCode.NotFound, retired.StatusCode);
        Assert.Empty((await owner.GetFromJsonAsync<PlannerDto>("/api/planner"))!.Items);
    }

    [PostgresFact]
    public async Task PlannerNotificationClaimsAreExclusiveAndFollowTheDeadline()
    {
        var telegram = new PlannerTelegram();
        await using var factory = await Factory(services =>
            services.AddHttpClient("TelegramIdentity").ConfigurePrimaryHttpMessageHandler(() => telegram));
        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var owner = await Browser(factory, telegramId);
        var profile = Assert.IsType<ProfileDto>(await owner.GetFromJsonAsync<ProfileDto>("/api/profile"));
        var yesterday = profile.Today.AddDays(-1);
        var overdue = new PlannerInput("Забрати посилку", "Не надсилати цю нотатку", "high", yesterday, new TimeOnly(12, 0), true, 0);

        async Task<PlannerItemDto> Add(PlannerInput input)
        {
            using var response = await owner.PutAsJsonAsync($"/api/planner/{Guid.NewGuid()}", input);
            response.EnsureSuccessStatusCode();
            return Assert.IsType<PlannerItemDto>(await response.Content.ReadFromJsonAsync<PlannerItemDto>());
        }

        var task = await Add(overdue);
        var disabled = await Add(overdue with { Title = "Без сповіщення", Notify = false });
        var complete = await Add(overdue with { Title = "Готово" });
        var upcoming = await Add(overdue with { Title = "Завтра", DueDate = profile.Today.AddDays(1) });
        using var completion = await owner.PutAsJsonAsync($"/api/planner/{complete.Id}/completion", new PlannerCompletion(true, complete.Version));
        completion.EnsureSuccessStatusCode();
        Assert.Equal("overdue", task.Status);
        var worker = Assert.Single(factory.Services.GetServices<IHostedService>().OfType<PlannerNotifications>());
        Task Send() => worker.Dispatch(SecurityTests.BotToken, "https://localhost", CancellationToken.None);

        await Task.WhenAll(Send(), Send());
        var message = Assert.Single(telegram.Messages);
        Assert.Equal(telegramId, message.GetProperty("chat_id").GetInt64());
        Assert.Equal("Прострочене завдання\n\nЗабрати посилку", message.GetProperty("text").GetString());
        var button = message.GetProperty("reply_markup").GetProperty("inline_keyboard")[0][0];
        Assert.Equal($"https://localhost/planner?task={task.Id:D}", button.GetProperty("web_app").GetProperty("url").GetString());
        var board = Assert.IsType<PlannerDto>(await owner.GetFromJsonAsync<PlannerDto>("/api/planner"));
        Assert.Equal("sent", board.Items.Single(x => x.Id == task.Id).NoticeState);
        Assert.All(board.Items.Where(x => x.Id == disabled.Id || x.Id == complete.Id || x.Id == upcoming.Id), item => Assert.Null(item.NoticeState));

        telegram.Failure = HttpStatusCode.BadGateway;
        using var moved = await owner.PutAsJsonAsync($"/api/planner/{task.Id}",
            overdue with { Version = task.Version, DueDate = yesterday.AddDays(-1) });
        moved.EnsureSuccessStatusCode();
        await Send();
        await Send();
        Assert.Equal(2, telegram.Messages.Count);
        board = Assert.IsType<PlannerDto>(await owner.GetFromJsonAsync<PlannerDto>("/api/planner"));
        Assert.Equal("unknown", board.Items.Single(x => x.Id == task.Id).NoticeState);

        telegram.Failure = HttpStatusCode.TooManyRequests;
        var limited = await Add(overdue with { Title = "Спробувати пізніше" });
        await Send();
        await Send();
        Assert.Equal(3, telegram.Messages.Count);
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<Database>();
        await db.PlannerItems.Where(x => x.UserId == profile.Id && x.Id == limited.Id)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.NoticeAfter, DateTimeOffset.UtcNow.AddSeconds(-1)));
        telegram.Failure = null;
        await Send();
        Assert.Equal(4, telegram.Messages.Count);
    }

    [Fact]
    public void PlannerConvertsDeadlinesAndRejectsAmbiguousLocalTimes()
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Kyiv");
        Assert.Equal(new DateTimeOffset(2026, 12, 3, 16, 0, 0, TimeSpan.Zero),
            PlannerService.Deadline(new DateOnly(2026, 12, 3), new TimeOnly(18, 0), zone));
        Assert.Equal("ambiguous_deadline", Assert.Throws<ApiError>(() =>
            PlannerService.Deadline(new DateOnly(2026, 10, 25), new TimeOnly(3, 30), zone)).Code);
        Assert.Equal("invalid_deadline", Assert.Throws<ApiError>(() =>
            PlannerService.Deadline(new DateOnly(2026, 12, 3), null, zone)).Code);
    }

    private sealed class PlannerTelegram : HttpMessageHandler
    {
        public ConcurrentQueue<JsonElement> Messages { get; } = new();
        public HttpStatusCode? Failure { get; set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Assert.EndsWith("/sendMessage", request.RequestUri?.AbsolutePath);
            var body = request.Content ?? throw new InvalidOperationException();
            Messages.Enqueue(await body.ReadFromJsonAsync<JsonElement>(cancellationToken));
            return Failure is { } status
                ? new HttpResponseMessage(status) { Content = JsonContent.Create(new { ok = false, parameters = new { retry_after = 60 } }) }
                : new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(new { ok = true }) };
        }
    }
}
