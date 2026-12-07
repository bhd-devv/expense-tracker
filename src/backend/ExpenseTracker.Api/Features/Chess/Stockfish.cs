using System.Globalization;
using System.Net.Sockets;
using System.Text;
using Chess;
using ExpenseTracker.Api.Infrastructure;

namespace ExpenseTracker.Api.Features.Chess;

public sealed record ChessEvaluation(int? Centipawns, int? MateIn, string? MatingSide, double WhiteChances);
public sealed record ChessVariationStep(string San, string From, string To, string Fen);
public sealed record ChessEngineLine(string[] Moves, string From, string To, string AfterFen,
    ChessVariationStep[]? Steps = null, string[]? LegalMoves = null);
public sealed record ChessEngineMove(int Ply, ChessEvaluation Before, ChessEvaluation After, double Loss, double Accuracy,
    string Quality, ChessEngineLine Recommendation);
public sealed record ChessSideReview(double? Accuracy, int Inaccuracies, int Mistakes, int Blunders);
public sealed record ChessEngineAnalysis(string Engine, int Nodes, ChessEngineMove[] Moves, ChessSideReview White,
    ChessSideReview Black, int[] KeyPlies);

public sealed class Stockfish(IConfiguration config)
{
    internal const int Nodes = 100_000;
    private static readonly TimeSpan CommandTimeout = TimeSpan.FromSeconds(10);

    public async Task<ChessEngineAnalysis> Analyze(ChessMoveDto[] moves, CancellationToken ct)
    {
        if (moves.Length == 0) throw Invalid();
        var host = config["Stockfish:Host"] ?? "localhost";
        var port = config.GetValue("Stockfish:Port", 8765);
        using var connection = new TcpClient { NoDelay = true };
        using (var handshake = Deadline(ct))
            await connection.ConnectAsync(host, port, handshake.Token);
        using var stream = connection.GetStream();
        using var reader = new StreamReader(stream, Encoding.ASCII, leaveOpen: true);
        await using var writer = new StreamWriter(stream, Encoding.ASCII, leaveOpen: true) { AutoFlush = true, NewLine = "\n" };

        string? engine = null;
        using (var handshake = Deadline(ct))
        {
            await Send(writer, "uci", handshake.Token);
            while (await Read(reader, handshake.Token) is { } line && line != "uciok")
                if (line.StartsWith("id name Stockfish", StringComparison.Ordinal)) engine = line["id name ".Length..];
            if (engine is null) throw Invalid();
            await Send(writer, "setoption name Threads value 1", handshake.Token);
            await Send(writer, "setoption name Hash value 32", handshake.Token);
            await Send(writer, "isready", handshake.Token);
            while (await Read(reader, handshake.Token) != "readyok") { }
        }

        // Send the initial position and complete move history for repetition and move counters.
        var position = new StringBuilder("position fen ").Append(moves[0].BeforeFen).Append(" moves");
        var before = await Search(reader, writer, position.ToString(), moves[0].Side, ct);
        var reviews = new List<ChessEngineMove>(moves.Length);
        for (var index = 0; index < moves.Length; index++)
        {
            var move = moves[index];
            var played = Uci(move);
            position.Append(' ').Append(played);
            var nextSide = move.Side == "white" ? "black" : "white";
            var after = await Search(reader, writer, position.ToString(), nextSide, ct);
            var line = Recommendation(move.BeforeFen, before);
            var best = before.BestMove == played;
            var loss = best ? 0 : Loss(before.Evaluation, after.Evaluation, move.Side);
            var accuracy = Math.Round(Math.Clamp(103.1668 * Math.Exp(-0.04354 * loss) - 3.1669, 0, 100), 1);
            var quality = loss switch
            {
                >= 20 => "blunder",
                >= 10 => "mistake",
                >= 5 => "inaccuracy",
                _ => best ? "best" : "good"
            };
            reviews.Add(new(move.Ply, before.Evaluation, after.Evaluation, Math.Round(loss, 1), accuracy, quality, line));
            before = after;
        }

        var keyPlies = reviews.Where(move => move.Loss >= 5).OrderByDescending(move => move.Loss)
            .Take(5).Select(move => move.Ply).ToArray();
        return new(engine, Nodes, reviews.ToArray(), Side("white"), Side("black"), keyPlies);

        ChessSideReview Side(string side)
        {
            var selected = reviews.Where((_, index) => moves[index].Side == side).ToArray();
            return new(selected.Length == 0 ? null : Math.Round(selected.Average(move => move.Accuracy), 1),
                selected.Count(move => move.Quality == "inaccuracy"), selected.Count(move => move.Quality == "mistake"),
                selected.Count(move => move.Quality == "blunder"));
        }
    }

    private static async Task<SearchResult> Search(StreamReader reader, StreamWriter writer, string position, string side, CancellationToken ct)
    {
        using var deadline = Deadline(ct);
        await Send(writer, position, deadline.Token);
        await Send(writer, $"go nodes {Nodes}", deadline.Token);

        ChessEvaluation? evaluation = null;
        while (true)
        {
            var line = await Read(reader, deadline.Token);
            if (line.StartsWith("bestmove ", StringComparison.Ordinal))
            {
                var bestMove = line.Split(' ', StringSplitOptions.RemoveEmptyEntries)[1];
                if (evaluation is null) throw Invalid();
                return new(evaluation, bestMove);
            }

            if (!line.StartsWith("info depth ", StringComparison.Ordinal)) continue;
            var tokens = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var score = Array.IndexOf(tokens, "score");
            if (score < 0 || tokens.Length <= score + 2 ||
                !int.TryParse(tokens[score + 2], NumberStyles.Integer, CultureInfo.InvariantCulture, out var value)) continue;

            // Stockfish may emit search bounds before reporting an exact score for the iteration.
            if (tokens.ElementAtOrDefault(score + 3) is "lowerbound" or "upperbound") continue;
            evaluation = tokens[score + 1] switch
            {
                "cp" => EvaluateCentipawns(value, side),
                "mate" => EvaluateMate(value, side),
                _ => throw Invalid()
            };
        }
    }

    // Only the single best move is kept: the review shows what to play instead, not a continuation.
    private static ChessEngineLine Recommendation(string fen, SearchResult search)
    {
        var uci = search.BestMove;
        if (!IsUci(uci)) throw Invalid();
        var board = ChessBoard.LoadFromFen(fen);
        var legal = LegalMoves(board);
        if (!legal.TryGetValue(uci, out var move) || move.San is not { Length: > 0 } san || !board.Move(move))
            throw Invalid();
        return new([san], uci[..2], uci[2..4], board.ToFen(), null, legal.Keys.ToArray());
    }

    private static Dictionary<string, Move> LegalMoves(ChessBoard board) =>
        board.Moves(allowAmbiguousCastle: false, generateSan: true).ToDictionary(
            move => ToUci(move.OriginalPosition.ToString(), move.NewPosition.ToString(), move.San ?? ""), StringComparer.Ordinal);

    internal static string Uci(ChessMoveDto move)
    {
        var uci = ToUci(move.From, move.To, move.San);
        return IsUci(uci) ? uci : throw Invalid();
    }

    private static string ToUci(string from, string to, string san)
    {
        var promotion = san.IndexOf('=');
        return from + to + (promotion < 0 ? "" : char.ToLowerInvariant(san[promotion + 1]).ToString());
    }

    private static bool IsUci(string move) => move.Length is 4 or 5 && move[0] is >= 'a' and <= 'h'
        && move[1] is >= '1' and <= '8' && move[2] is >= 'a' and <= 'h' && move[3] is >= '1' and <= '8'
        && (move.Length == 4 || move[4] is 'q' or 'r' or 'b' or 'n');

    private static ChessEvaluation EvaluateCentipawns(int value, string side)
    {
        var white = side == "white" ? value : -value;
        return new(white, null, null, 100 / (1 + Math.Exp(-0.00368208 * Math.Clamp(white, -1000, 1000))));
    }

    private static ChessEvaluation EvaluateMate(int moves, string side)
    {
        // UCI mate 0 means the side to move is already checkmated.
        var whiteMates = (moves > 0) == (side == "white");
        return new(null, Math.Abs(moves), whiteMates ? "white" : "black", whiteMates ? 100 : 0);
    }

    private static double Loss(ChessEvaluation before, ChessEvaluation after, string side) =>
        Math.Max(0, (before.WhiteChances - after.WhiteChances) * (side == "white" ? 1 : -1));

    private static CancellationTokenSource Deadline(CancellationToken ct)
    {
        var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(CommandTimeout);
        return deadline;
    }

    private static Task Send(StreamWriter writer, string command, CancellationToken ct) => writer.WriteLineAsync(command.AsMemory(), ct);
    private static async Task<string> Read(StreamReader reader, CancellationToken ct) =>
        await reader.ReadLineAsync(ct) ?? throw Invalid();

    private static ApiError Invalid() => new("chess_engine_invalid_response", 503);
    private sealed record SearchResult(ChessEvaluation Evaluation, string BestMove);
}
