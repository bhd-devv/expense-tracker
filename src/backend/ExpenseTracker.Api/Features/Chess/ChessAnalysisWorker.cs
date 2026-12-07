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
                .SetProperty(game => game.ErrorCode, "chess_ai_interrupted").SetProperty(game => game.LeaseUntil, (DateTimeOffset?)null)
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
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(AnalysisTimeout);
        try
        {
            var moves = JsonSerializer.Deserialize<ChessMoveDto[]>(job.MovesJson, ChessService.JsonOptions)
                ?? throw new JsonException();
            var service = scope.ServiceProvider.GetRequiredService<Sub2Api>();
            var result = await service.Analyze(job.Result, job.Language, moves, deadline.Token);
            analysis = JsonSerializer.Serialize(result, ChessService.JsonOptions);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception error)
        {
            failure = error is ApiError api ? api.Code : "chess_ai_unavailable";
            logger.LogWarning("Chess analysis failed gameId={GameId} code={Code} failure={Failure}", job.Id, failure, error.GetType().Name);
        }

        // A worker whose lease has expired cannot overwrite a later attempt.
        await db.ChessGames.Where(game => game.Id == job.Id && game.Version == job.Version + 1 && game.Status == "processing")
            .ExecuteUpdateAsync(set => set.SetProperty(game => game.Status, failure == null ? "ready" : "failed")
                .SetProperty(game => game.AnalysisJson, analysis).SetProperty(game => game.ErrorCode, failure)
                .SetProperty(game => game.LeaseUntil, (DateTimeOffset?)null)
                .SetProperty(game => game.Version, game => game.Version + 1), ct);
        return true;
    }
}
