using System.Globalization;
using System.Text.Json;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Chess;

public sealed record CreateChessGameRequest(string Pgn, Guid RequestId);
public sealed record RetryChessAnalysisRequest(int Version);
public sealed record ChessMoveDto(int Ply, int MoveNumber, string Side, string San, string BeforeFen, string AfterFen, string From, string To);
public sealed record ChessMoveAnalysis(int Ply, string Quality, string Explanation, string BestMove);
public sealed record ChessOverview(string Summary, string TurningPoint, string[] TrainingPlan);
public sealed record ChessAnalysisDto(ChessOverview Overview, ChessMoveAnalysis[] Moves);
public sealed record ChessGameSummaryDto(Guid Id, string? White, string? Black, string Result, DateOnly? PlayedOn,
    string Status, DateTimeOffset CreatedAt, int MoveCount);
public sealed record ChessGamePage(ChessGameSummaryDto[] Items, bool HasMore);
public sealed record ChessGameDto(ChessGameSummaryDto Game, string Pgn, string? Site, string? Event, string? ErrorCode,
    int Version, ChessMoveDto[] Moves, ChessAnalysisDto? Analysis);

public sealed class ChessGame
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public Guid RequestId { get; set; }
    public string Pgn { get; set; } = "";
    public string MovesJson { get; set; } = "[]";
    public int MoveCount { get; set; }
    public string? White { get; set; }
    public string? Black { get; set; }
    public string Result { get; set; } = "*";
    public string? Site { get; set; }
    public string? Event { get; set; }
    public DateOnly? PlayedOn { get; set; }
    public string Language { get; set; } = "uk";
    public string Status { get; set; } = "queued";
    public string? AnalysisJson { get; set; }
    public string? ErrorCode { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LeaseUntil { get; set; }
    public int Version { get; set; } = 1;
}

public sealed class ChessService(Database db, TimeProvider clock)
{
    internal static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private const int PageSize = 25;

    public async Task<ChessGamePage> List(User user, int page, CancellationToken ct)
    {
        if (page is < 0 or > 100_000) throw new ApiError("invalid_filter");
        var items = await db.ChessGames.AsNoTracking().Where(x => x.UserId == user.Id)
            .OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id).Skip(page * PageSize).Take(PageSize + 1)
            .Select(x => new ChessGameSummaryDto(x.Id, x.White, x.Black, x.Result, x.PlayedOn, x.Status, x.CreatedAt, x.MoveCount))
            .ToArrayAsync(ct);
        return new(items.Take(PageSize).ToArray(), items.Length > PageSize);
    }

    public async Task<ChessGameDto> Find(User user, Guid id, CancellationToken ct) =>
        View(await db.ChessGames.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == user.Id && x.Id == id, ct)
            ?? throw new ApiError("not_found", 404));

    public async Task<ChessGameDto> Create(User user, CreateChessGameRequest input, CancellationToken ct)
    {
        if (input.RequestId == Guid.Empty) throw new ApiError("invalid_request_id");
        var parsed = PgnParser.Parse(input.Pgn);
        await using var transaction = await db.LockUser(user, ct);
        var existing = await db.ChessGames.AsNoTracking()
            .SingleOrDefaultAsync(x => x.UserId == user.Id && x.RequestId == input.RequestId, ct);
        if (existing is not null)
        {
            if (existing.Pgn != parsed.Pgn) throw new ApiError("idempotency_conflict", 409);
            return View(existing);
        }
        await CheckQueue(user, ct);
        var game = new ChessGame
        {
            UserId = user.Id,
            RequestId = input.RequestId,
            Pgn = parsed.Pgn,
            MovesJson = JsonSerializer.Serialize(parsed.Moves, JsonOptions),
            MoveCount = parsed.Moves.Length,
            White = parsed.Tag("White", 120),
            Black = parsed.Tag("Black", 120),
            Result = parsed.Result,
            Site = parsed.Tag("Site", 200),
            Event = parsed.Tag("Event", 200),
            PlayedOn = DateOnly.TryParseExact(parsed.Tag("Date", 10), ["yyyy.MM.dd", "yyyy-MM-dd"],
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) ? date : null,
            Language = user.Language,
            CreatedAt = clock.GetUtcNow()
        };
        db.ChessGames.Add(game);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return View(game);
    }

    public async Task<ChessGameDto> Retry(User user, Guid id, int version, CancellationToken ct)
    {
        await using var transaction = await db.LockUser(user, ct);
        var game = await db.ChessGames.SingleOrDefaultAsync(x => x.UserId == user.Id && x.Id == id, ct)
            ?? throw new ApiError("not_found", 404);
        if (game.Status != "failed" || game.Version != version) return View(game);

        await CheckQueue(user, ct);
        game.Status = "queued";
        game.ErrorCode = null;
        game.LeaseUntil = null;
        game.Version++;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return View(game);
    }

    private async Task CheckQueue(User user, CancellationToken ct)
    {
        if (await db.ChessGames.CountAsync(x => x.UserId == user.Id && (x.Status == "queued" || x.Status == "processing"), ct) >= 5)
            throw new ApiError("chess_queue_full", 429);
    }

    private static ChessGameDto View(ChessGame game)
    {
        var summary = new ChessGameSummaryDto(game.Id, game.White, game.Black, game.Result, game.PlayedOn, game.Status, game.CreatedAt, game.MoveCount);
        return new(summary, game.Pgn, game.Site, game.Event, game.ErrorCode, game.Version,
            JsonSerializer.Deserialize<ChessMoveDto[]>(game.MovesJson, JsonOptions) ?? [],
            game.AnalysisJson is null ? null : JsonSerializer.Deserialize<ChessAnalysisDto>(game.AnalysisJson, JsonOptions));
    }
}

public static class ChessEndpoints
{
    public static void MapChess(this RouteGroupBuilder group)
    {
        var games = group.MapGroup("/chess/games");
        games.MapGet("", async (int? page, HttpContext context, UserService users, ChessService chess, CancellationToken ct) =>
            await chess.List(await users.Current(context, ct), page ?? 0, ct));
        games.MapGet("/{id:guid}", async (Guid id, HttpContext context, UserService users, ChessService chess, CancellationToken ct) =>
            await chess.Find(await users.Current(context, ct), id, ct));
        games.MapPost("", async (CreateChessGameRequest input, HttpContext context, UserService users, ChessService chess, CancellationToken ct) =>
            await chess.Create(await users.Current(context, ct), input, ct)).RequireRateLimiting("ai");
        games.MapPost("/{id:guid}/analysis", async (Guid id, RetryChessAnalysisRequest input, HttpContext context,
            UserService users, ChessService chess, CancellationToken ct) =>
            await chess.Retry(await users.Current(context, ct), id, input.Version, ct)).RequireRateLimiting("ai");
    }
}
