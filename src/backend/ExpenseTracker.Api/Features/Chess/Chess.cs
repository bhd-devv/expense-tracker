using System.Globalization;
using System.Text.Json;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Chess;

public sealed record CreateChessGameRequest(string Pgn, Guid RequestId);
public sealed record RetryChessAnalysisRequest(int Version);
public sealed record ChessMoveDto(int Ply, int MoveNumber, string Side, string San, string BeforeFen, string AfterFen, string From, string To);
public sealed record ChessGameSummaryDto(Guid Id, string? White, string? Black, string Result, DateOnly? PlayedOn,
    string Status, DateTimeOffset CreatedAt, int MoveCount, string? Title);
public sealed record ChessGamePage(ChessGameSummaryDto[] Items, bool HasMore);
public sealed record ChessGameDto(ChessGameSummaryDto Game, string Pgn, string? Site, string? Event, string? ErrorCode,
    int Version, ChessMoveDto[] Moves, ChessEngineAnalysis? Analysis, ChessExplanationDto[] Explanations, string? Summary);
public sealed record ExplainChessMoveRequest(int Ply);
public sealed record ChessExplanationDto(int Ply, string Text);

/// <summary>AI comparison of one of the player's own moves with the engine's best move, cached per language.</summary>
public sealed class ChessExplanation
{
    /// <summary>The only kind in use; earlier "played"/"best" notes are ignored.</summary>
    public const string Comparison = "compare";

    public Guid GameId { get; set; }
    public int Ply { get; set; }
    public string Kind { get; set; } = Comparison;
    public string Language { get; set; } = "uk";
    public string Text { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}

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
    public string Status { get; set; } = "queued";
    public string? AnalysisJson { get; set; }
    public string? ErrorCode { get; set; }
    /// <summary>AI title and teaser written after analysis; null without AI consent or when Sub2API fails.</summary>
    public string? Title { get; set; }
    public string? Summary { get; set; }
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
            .Select(x => new ChessGameSummaryDto(x.Id, x.White, x.Black, x.Result, x.PlayedOn, x.Status, x.CreatedAt, x.MoveCount,
                x.Title))
            .ToArrayAsync(ct);
        return new(items.Take(PageSize).ToArray(), items.Length > PageSize);
    }

    public async Task<ChessGameDto> Find(User user, Guid id, CancellationToken ct)
    {
        var game = await db.ChessGames.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == user.Id && x.Id == id, ct)
            ?? throw new ApiError("not_found", 404);
        var language = Language(user);
        var explanations = await db.ChessExplanations.AsNoTracking()
            .Where(x => x.GameId == game.Id && x.Language == language && x.Kind == ChessExplanation.Comparison)
            .OrderBy(x => x.Ply)
            .Select(x => new ChessExplanationDto(x.Ply, x.Text)).ToArrayAsync(ct);
        return View(game, explanations);
    }

    public async Task<ChessExplanationDto> Explain(User user, Guid id, ExplainChessMoveRequest input, Sub2Api ai, CancellationToken ct)
    {
        if (!user.AiConsent) throw new ApiError("ai_consent_required", 403);
        var game = await db.ChessGames.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == user.Id && x.Id == id, ct)
            ?? throw new ApiError("not_found", 404);
        var analysis = game.AnalysisJson is null ? null
            : JsonSerializer.Deserialize<ChessEngineAnalysis>(game.AnalysisJson, JsonOptions);
        var moves = JsonSerializer.Deserialize<ChessMoveDto[]>(game.MovesJson, JsonOptions) ?? [];
        if (analysis is null || analysis.Moves.Length != moves.Length) throw new ApiError("chess_analysis_required", 409);
        if (input.Ply < 1 || input.Ply > moves.Length) throw new ApiError("invalid_ply");

        // Only the player's own moves are explained; the side comes from the saved chess username.
        var side = PlayerSide(user.ChessUsername, game.White, game.Black) ?? throw new ApiError("chess_side_unknown", 409);
        var move = moves[input.Ply - 1];
        var review = analysis.Moves[input.Ply - 1];
        if (move.Side != side) throw new ApiError("chess_not_your_move", 403);
        // There is nothing to compare when the player already found the engine's move.
        if (review.Quality == "best") throw new ApiError("chess_best_played");

        var language = Language(user);
        var cached = await Cached(game.Id, input, language, ct);
        if (cached is not null) return cached;

        var facts = new
        {
            Side = side,
            move.MoveNumber,
            Fen = move.BeforeFen,
            PlayedMove = move.San,
            BestMove = review.Recommendation.Moves[0],
            review.Quality,
            EvaluationBefore = Perspective(review.Before, side),
            EvaluationAfterPlayed = Perspective(review.After, side),
            Loss = review.Loss,
            PositionAfterPlayed = move.AfterFen,
            PositionAfterBest = review.Recommendation.AfterFen,
            RecentMoves = moves[Math.Max(0, input.Ply - 9)..(input.Ply - 1)].Select(x => x.San).ToArray()
        };
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(75));
        var text = await ai.Explain(language, facts, deadline.Token);

        db.ChessExplanations.Add(new ChessExplanation
        {
            GameId = game.Id,
            Ply = input.Ply,
            Language = language,
            Text = text,
            CreatedAt = clock.GetUtcNow()
        });
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException error) when (error.InnerException is Npgsql.PostgresException { SqlState: "23505" })
        {
            // A parallel request stored the note first; keep a single answer.
            db.ChangeTracker.Clear();
            return await Cached(game.Id, input, language, ct) ?? throw new ApiError("conflict", 409);
        }
        catch (DbUpdateException error) when (error.InnerException is Npgsql.PostgresException { SqlState: "23503" })
        {
            throw new ApiError("not_found", 404);
        }
        return new(input.Ply, text);
    }

    internal static string? PlayerSide(string? username, string? white, string? black)
    {
        var name = username?.Trim();
        if (string.IsNullOrEmpty(name)) return null;
        var isWhite = string.Equals(name, white?.Trim(), StringComparison.OrdinalIgnoreCase);
        var isBlack = string.Equals(name, black?.Trim(), StringComparison.OrdinalIgnoreCase);
        return isWhite == isBlack ? null : isWhite ? "white" : "black";
    }

    private static string Language(User user) => user.Language == "en" ? "en" : "uk";

    private static string Perspective(ChessEvaluation value, string side)
    {
        if (value.MateIn is { } mate && value.MatingSide is { } winner)
            return mate == 0
                ? winner == side ? "checkmate delivered" : "checkmated"
                : $"mate in {mate} for {(winner == side ? "you" : "the opponent")}";
        var pawns = (value.Centipawns ?? 0) / 100m * (side == "white" ? 1 : -1);
        return pawns.ToString("+0.00;-0.00;0.00", CultureInfo.InvariantCulture);
    }

    private Task<ChessExplanationDto?> Cached(Guid game, ExplainChessMoveRequest input, string language, CancellationToken ct) =>
        db.ChessExplanations.AsNoTracking()
            .Where(x => x.GameId == game && x.Ply == input.Ply && x.Kind == ChessExplanation.Comparison
                && x.Language == language)
            .Select(x => new ChessExplanationDto(x.Ply, x.Text)).SingleOrDefaultAsync(ct)!;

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
            CreatedAt = clock.GetUtcNow()
        };
        db.ChessGames.Add(game);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return View(game);
    }

    /// <summary>
    /// Removes the game for good; its AI notes go with it by the cascading key.
    /// A running analysis finishes against a missing row and changes nothing.
    /// </summary>
    public async Task Delete(User user, Guid id, CancellationToken ct)
    {
        var deleted = await db.ChessGames.Where(x => x.UserId == user.Id && x.Id == id).ExecuteDeleteAsync(ct);
        if (deleted == 0) throw new ApiError("not_found", 404);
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

    private static ChessGameDto View(ChessGame game, ChessExplanationDto[]? explanations = null)
    {
        var summary = new ChessGameSummaryDto(game.Id, game.White, game.Black, game.Result, game.PlayedOn, game.Status, game.CreatedAt,
            game.MoveCount, game.Title);
        return new(summary, game.Pgn, game.Site, game.Event, game.ErrorCode, game.Version,
            JsonSerializer.Deserialize<ChessMoveDto[]>(game.MovesJson, JsonOptions) ?? [],
            game.AnalysisJson is null ? null : JsonSerializer.Deserialize<ChessEngineAnalysis>(game.AnalysisJson, JsonOptions),
            explanations ?? [], game.Summary);
    }

    /// <summary>
    /// Whole-game facts for the AI title and teaser: result, accuracy, error counts and a sampled curve of
    /// winning chances from the player's side. No names, PGN headers or moves leave the app.
    /// </summary>
    internal static object DescriptionFacts(ChessEngineAnalysis analysis, string result, string? side)
    {
        var perspective = side ?? "white";
        double Chances(ChessEvaluation value) =>
            Math.Round(perspective == "white" ? value.WhiteChances : 100 - value.WhiteChances);
        var points = new List<double> { Chances(analysis.Moves[0].Before) };
        points.AddRange(analysis.Moves.Select(move => Chances(move.After)));
        var step = Math.Max(1, (int)Math.Ceiling(points.Count / 16.0));
        var curve = points.Where((_, index) => index % step == 0 || index == points.Count - 1).ToArray();
        var (mine, theirs) = perspective == "white" ? (analysis.White, analysis.Black) : (analysis.Black, analysis.White);
        var outcome = result switch
        {
            "1/2-1/2" => "draw",
            "1-0" => perspective == "white" ? "win" : "loss",
            "0-1" => perspective == "black" ? "win" : "loss",
            _ => "unfinished"
        };
        return new
        {
            PlayerSide = side,
            Result = outcome,
            FullMoves = (analysis.Moves.Length + 1) / 2,
            Player = mine,
            Opponent = theirs,
            TurningPoints = analysis.KeyPlies.Length,
            Chances = curve
        };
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
        games.MapDelete("/{id:guid}", async (Guid id, HttpContext context, UserService users, ChessService chess, CancellationToken ct) =>
        {
            await chess.Delete(await users.Current(context, ct), id, ct);
            return Results.NoContent();
        }).Produces(StatusCodes.Status204NoContent);
        games.MapPost("", async (CreateChessGameRequest input, HttpContext context, UserService users, ChessService chess, CancellationToken ct) =>
            await chess.Create(await users.Current(context, ct), input, ct)).RequireRateLimiting("ai");
        games.MapPost("/{id:guid}/analysis", async (Guid id, RetryChessAnalysisRequest input, HttpContext context,
            UserService users, ChessService chess, CancellationToken ct) =>
            await chess.Retry(await users.Current(context, ct), id, input.Version, ct)).RequireRateLimiting("ai");
        games.MapPost("/{id:guid}/explanations", async (Guid id, ExplainChessMoveRequest input, HttpContext context,
            UserService users, ChessService chess, Sub2Api ai, CancellationToken ct) =>
            await chess.Explain(await users.Current(context, ct), id, input, ai, ct)).RequireRateLimiting("ai");
    }
}
