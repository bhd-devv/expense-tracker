using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Planner;

public sealed class PlannerNotifications(IServiceScopeFactory scopes, IHttpClientFactory clients,
    IConfiguration configuration, TimeProvider clock, ILogger<PlannerNotifications> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var token = configuration["Telegram:BotToken"];
        if (string.IsNullOrWhiteSpace(token)) return;
        var origin = configuration["App:Origin"]!.TrimEnd('/');
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(20), clock);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try { await Dispatch(token, origin, stoppingToken); }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogError("Planner notifications failed: {Failure}", JsonSerializer.Serialize(SafeError.Describe(error)));
            }
        }
    }

    internal async Task Dispatch(string token, string origin, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<Database>();
        var now = clock.GetUtcNow();
        await db.PlannerItems.Where(x => x.NoticeState == "sending" && x.NoticeAfter <= now)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.NoticeState, "unknown").SetProperty(x => x.NoticeAfter, (DateTimeOffset?)null), ct);
        var eligible = db.PlannerItems.Where(x => x.Notify && !x.Deleted && x.CompletedAt == null
            && x.NoticeState == null && x.NoticeAfter <= now);
        var due = await (from item in eligible
                         join user in db.Users on item.UserId equals user.Id
                         orderby item.NoticeAfter, item.UserId, item.Id
                         select new { item.Id, item.UserId, item.Title, item.Version, user.TelegramId, user.Language })
            .Take(20).ToListAsync(ct);
        if (due.Count == 0) return;

        using var client = clients.CreateClient("TelegramIdentity");
        foreach (var item in due)
        {
            var attempt = Guid.NewGuid();
            var expires = clock.GetUtcNow().AddMinutes(1);
            var claimed = await eligible.Where(x => x.UserId == item.UserId && x.Id == item.Id && x.Version == item.Version)
                .ExecuteUpdateAsync(set => set.SetProperty(x => x.NoticeState, "sending").SetProperty(x => x.NoticeAttempt, attempt)
                    .SetProperty(x => x.NoticeAfter, expires), ct);
            if (claimed == 0) continue;

            var current = db.PlannerItems.Where(x => x.UserId == item.UserId && x.Id == item.Id
                && x.NoticeAttempt == attempt && x.NoticeState == "sending");
            var latest = await current.AsNoTracking().Where(x => x.Notify && !x.Deleted && x.CompletedAt == null)
                .Select(x => x.Title).SingleOrDefaultAsync(ct);
            if (latest is null)
            {
                await Finish(current, null, now, ct);
                continue;
            }

            var english = item.Language == "en";
            var prefix = english ? "Overdue task" : "Прострочене завдання";
            var linkText = english ? "Open task" : "Відкрити завдання";
            string? state;
            DateTimeOffset? retry = null;
            try
            {
                using var response = await client.PostAsJsonAsync($"/bot{token}/sendMessage", new
                {
                    chat_id = item.TelegramId,
                    text = $"{prefix}\n\n{latest}",
                    link_preview_options = new { is_disabled = true },
                    reply_markup = new
                    {
                        inline_keyboard = new[] { new[] { new { text = linkText, web_app = new { url = $"{origin}/planner?task={item.Id:D}" } } } }
                    }
                }, ct);
                if (response.StatusCode == HttpStatusCode.TooManyRequests)
                {
                    var limit = await response.Content.ReadFromJsonAsync<TelegramResult>(ct);
                    retry = clock.GetUtcNow().AddSeconds(Math.Clamp(limit?.Parameters?.RetryAfter ?? 60, 1, 86400));
                    state = null;
                }
                else if (response.IsSuccessStatusCode)
                {
                    var result = await response.Content.ReadFromJsonAsync<TelegramResult>(ct);
                    state = result?.Ok == true ? "sent" : "unknown";
                }
                else state = (int)response.StatusCode is >= 400 and < 500 ? "failed" : "unknown";
            }
            catch (Exception error) when (error is HttpRequestException or JsonException or NotSupportedException
                || error is OperationCanceledException && !ct.IsCancellationRequested)
            {
                state = "unknown";
            }

            await Finish(current, state, retry, ct);
            if (retry is { } retryAt)
            {
                // A bot-wide throttle can affect other due items too.
                await eligible.ExecuteUpdateAsync(set => set.SetProperty(x => x.NoticeAfter, retryAt), ct);
                break;
            }
        }
    }

    private static Task<int> Finish(IQueryable<PlannerItem> current, string? state, DateTimeOffset? retry, CancellationToken ct) =>
        current.ExecuteUpdateAsync(set => set.SetProperty(x => x.NoticeState, state).SetProperty(x => x.NoticeAfter, retry)
            .SetProperty(x => x.NoticeAttempt, (Guid?)null), ct);

    private sealed record TelegramResult(bool Ok, TelegramParameters? Parameters);
    private sealed record TelegramParameters([property: JsonPropertyName("retry_after")] int RetryAfter);
}
