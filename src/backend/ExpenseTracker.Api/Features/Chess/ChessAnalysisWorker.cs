using System.Text.Json;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Chess;

public sealed class ChessAnalysisWorker(IServiceScopeFactory scopes, TimeProvider clock, ILogger<ChessAnalysisWorker> logger)
    : BackgroundService
{
    private static readonly TimeSpan AnalysisTimeout = TimeSpan.FromMinutes(15);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (await ProcessNext(stoppingToken)) continue;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception error)
            {
                logger.LogWarning("Chess queue unavailable failure={Failure}", error.GetType().Name);
            }
            await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken);
        }
    }

    private async Task<bool> ProcessNext(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<Database>();
        var now = clock.GetUtcNow();
        await db.ChessGames.Where(game => game.Status == "processing" && game.LeaseUntil <= now)
            .ExecuteUpdateAsync(set => set.SetProperty(game => game.Status, "failed")
                .SetProperty(game => game.ErrorCode, "chess_engine_interrupted").SetProperty(game => game.LeaseUntil, (DateTimeOffset?)null)
                .SetProperty(game => game.Version, game => game.Version + 1), ct);

        var job = await db.ChessGames.AsNoTracking().Where(game => game.Status == "queued")
            .OrderBy(game => game.CreatedAt).ThenBy(game => game.Id).FirstOrDefaultAsync(ct);
        if (job is null) return false;

        var lease = now + AnalysisTimeout + TimeSpan.FromMinutes(1);
        var claimed = await db.ChessGames.Where(game => game.Id == job.Id && game.Version == job.Version && game.Status == "queued")
            .ExecuteUpdateAsync(set => set.SetProperty(game => game.Status, "processing").SetProperty(game => game.LeaseUntil, lease)
                .SetProperty(game => game.Version, game => game.Version + 1), ct);
        if (claimed == 0) return true;

        string? analysis = null;
        string? failure = null;
        Sub2Api.GameDescription? description = null;
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(AnalysisTimeout);
        try
        {
            var moves = JsonSerializer.Deserialize<ChessMoveDto[]>(job.MovesJson, ChessService.JsonOptions)
                ?? throw new JsonException();
            var service = scope.ServiceProvider.GetRequiredService<Stockfish>();
            var result = await service.Analyze(moves, deadline.Token);
            analysis = JsonSerializer.Serialize(result, ChessService.JsonOptions);
            description = await Describe(scope.ServiceProvider, db, job, result, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception error)
        {
            failure = error is ApiError api ? api.Code : "chess_engine_unavailable";
            logger.LogWarning("Chess analysis failed gameId={GameId} code={Code} failure={Failure}", job.Id, failure, error.GetType().Name);
        }

        // A worker whose lease has expired cannot overwrite a later attempt.
        await db.ChessGames.Where(game => game.Id == job.Id && game.Version == job.Version + 1 && game.Status == "processing")
            .ExecuteUpdateAsync(set => set.SetProperty(game => game.Status, failure == null ? "ready" : "failed")
                .SetProperty(game => game.AnalysisJson, analysis).SetProperty(game => game.ErrorCode, failure)
                .SetProperty(game => game.Title, description == null ? null : description.Title)
                .SetProperty(game => game.Summary, description == null ? null : description.Summary)
                .SetProperty(game => game.LeaseUntil, (DateTimeOffset?)null)
                .SetProperty(game => game.Version, game => game.Version + 1), ct);
        return true;
    }

    /// <summary>
    /// Optional AI title and teaser, only with the owner's AI consent and a configured Sub2API.
    /// A failure leaves them empty and never fails the Stockfish analysis.
    /// </summary>
    private async Task<Sub2Api.GameDescription?> Describe(IServiceProvider services, Database db, ChessGame job,
        ChessEngineAnalysis analysis, CancellationToken ct)
    {
        var ai = services.GetRequiredService<Sub2Api>();
        if (!ai.Configured || analysis.Moves.Length == 0) return null;
        var owner = await db.Users.AsNoTracking().Where(user => user.Id == job.UserId)
            .Select(user => new { user.AiConsent, user.Language, user.ChessUsername }).SingleOrDefaultAsync(ct);
        if (owner is not { AiConsent: true }) return null;

        var side = ChessService.PlayerSide(owner.ChessUsername, job.White, job.Black);
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(75));
        try
        {
            return await ai.Describe(owner.Language == "en" ? "en" : "uk",
                ChessService.DescriptionFacts(analysis, job.Result, side), deadline.Token);
        }
        catch (Exception error) when (error is ApiError || (error is OperationCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning("Chess description skipped gameId={GameId} failure={Failure}", job.Id,
                error is ApiError api ? api.Code : "timeout");
            return null;
        }
    }
}
