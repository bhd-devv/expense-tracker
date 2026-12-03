using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using ExpenseTracker.Api.Features.Expenses;
using ExpenseTracker.Api.Infrastructure;

namespace ExpenseTracker.Api.Features.Planner;

public sealed record PlannerDraftRequest(string Text);
public sealed record PlannerDraftDto(string Title, string Notes, string Priority, DateOnly? DueDate, TimeOnly? DueTime,
    bool NeedsClarification, string Transcript);
public sealed record AiPlannerDraft(
    [property: JsonPropertyName("title")] string Title,
    [property: JsonPropertyName("notes")] string Notes,
    [property: JsonPropertyName("priority")] string Priority,
    [property: JsonPropertyName("dueDate")] string? DueDate,
    [property: JsonPropertyName("dueTime")] string? DueTime,
    [property: JsonPropertyName("needsClarification")] bool NeedsClarification);

public sealed class PlannerDrafts(OpenRouter ai, TimeProvider clock)
{
    internal static void CheckConsent(User user)
    {
        if (!user.AiConsent) throw new ApiError("ai_consent_required", 403);
    }

    public async Task<PlannerDraftDto> Create(User user, string text, byte[]? audio, CancellationToken ct, DateTimeOffset? receivedAt = null)
    {
        CheckConsent(user);
        var zone = TimeZoneInfo.FindSystemTimeZoneById(user.TimeZone);
        var localNow = TimeZoneInfo.ConvertTime(receivedAt ?? clock.GetUtcNow(), zone);
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(75));
        try
        {
            var transcript = audio is not null ? await ai.Transcribe(audio, deadline.Token) : Rules.Text(text, 2000);
            var result = await ai.ParsePlanner(transcript, localNow, deadline.Token);
            if (string.IsNullOrWhiteSpace(result.Title) || result.Title.Trim().Length > 120 || result.Notes.Trim().Length > 1000
                || !PlannerService.Priorities.Contains(result.Priority))
                throw new ApiError("planner_unclear");
            var clarification = result.NeedsClarification;
            DateOnly? date = null;
            TimeOnly? time = null;
            if (!clarification && result.DueDate is not null)
            {
                if (DateOnly.TryParseExact(result.DueDate, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day)
                    && TimeOnly.TryParseExact(result.DueTime ?? "23:59", "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var hour))
                {
                    try
                    {
                        PlannerService.Deadline(day, hour, zone);
                        date = day;
                        time = hour;
                    }
                    catch (ApiError) { clarification = true; }
                }
                else clarification = true;
            }
            else if (result.DueTime is not null) clarification = true;
            return new(result.Title.Trim(), result.Notes.Trim(), result.Priority, date, time, clarification, transcript);
        }
        catch (Exception error) when (error is JsonException or HttpRequestException
            || error is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new ApiError("ai_unavailable", 503);
        }
    }
}
