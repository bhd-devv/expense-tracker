using ExpenseTracker.Api.Features.Expenses;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Infrastructure;

namespace ExpenseTracker.Api.Features.Planner;

public static class PlannerEndpoints
{
    public static void MapPlanner(this RouteGroupBuilder group)
    {
        group.MapGet("/planner", async (string? scope, string? search, int? page, HttpContext context, UserService users, PlannerService planner, CancellationToken ct) =>
            await planner.List(await users.Current(context, ct), scope, search, page ?? 0, ct));
        group.MapGet("/planner/{id:guid}", async (Guid id, HttpContext context, UserService users, PlannerService planner, CancellationToken ct) =>
            await planner.Get(await users.Current(context, ct), id, ct));
        group.MapPut("/planner/{id:guid}", async (Guid id, PlannerInput input, HttpContext context, UserService users, PlannerService planner, CancellationToken ct) =>
            await planner.Save(await users.Current(context, ct), id, input, ct));
        group.MapPut("/planner/{id:guid}/completion", async (Guid id, PlannerCompletion input, HttpContext context, UserService users, PlannerService planner, CancellationToken ct) =>
            await planner.Complete(await users.Current(context, ct), id, input, ct));
        group.MapDelete("/planner/{id:guid}", async (Guid id, int version, HttpContext context, UserService users, PlannerService planner, CancellationToken ct) =>
        {
            await planner.Delete(await users.Current(context, ct), id, version, ct);
            return Results.NoContent();
        }).Produces(StatusCodes.Status204NoContent);
        group.MapPost("/planner/draft", async (PlannerDraftRequest input, HttpContext context, UserService users, PlannerDrafts drafts, CancellationToken ct) =>
            await drafts.Create(await users.Current(context, ct), input.Text, null, ct)).RequireRateLimiting("ai");
        group.MapPost("/planner/draft/audio", async (HttpRequest request, HttpContext context, UserService users, PlannerDrafts drafts, ILogger<OpenRouter> logger, TimeProvider clock, CancellationToken ct) =>
        {
            var user = await users.Current(context, ct);
            var receivedAt = clock.GetUtcNow();
            PlannerDrafts.CheckConsent(user);
            if (!request.HasFormContentType) throw new ApiError("invalid_audio");
            var form = await request.ReadFormAsync(ct);
            var file = form.Files.GetFile("audio") ?? throw new ApiError("invalid_audio");
            if (file.Length is <= 0 or > 10 * 1024 * 1024) throw new ApiError("audio_too_large", 413);
            await using var stream = file.OpenReadStream();
            return await drafts.Create(user, "", await OpenRouter.NormalizeAudio(stream, ct, logger), ct, receivedAt);
        }).DisableAntiforgery().RequireRateLimiting("ai");
    }
}
