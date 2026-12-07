using System.Globalization;
using System.Text.RegularExpressions;
using Chess;
using ExpenseTracker.Api.Infrastructure;

namespace ExpenseTracker.Api.Features.Chess;

internal sealed record ParsedChessGame(string Pgn, string Result, IReadOnlyDictionary<string, string> Tags, ChessMoveDto[] Moves)
{
    public string? Tag(string name, int maximumLength)
    {
        if (!Tags.TryGetValue(name, out var value) || string.IsNullOrWhiteSpace(value)) return null;
        return value[..Math.Min(maximumLength, value.Length)];
    }
}

internal static partial class PgnParser
{
    internal const int MaximumPlies = 500;

    [GeneratedRegex(@"^\[(?<name>[A-Za-z0-9_]+)\s+""(?<value>(?:\\.|[^""\\])*)""\][ \t]*$", RegexOptions.Multiline)]
    private static partial Regex TagPattern();

    [GeneratedRegex(@"\{[^}]*\}|;[^\n]*|^%[^\n]*|\(|\)|\$\d+|[^\s{}();$]+|[{}$]", RegexOptions.Multiline)]
    private static partial Regex TokenPattern();

    [GeneratedRegex(@"^\d+\.(?:\.\.)?")]
    private static partial Regex MoveNumber();

    [GeneratedRegex(@"^(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?$")]
    private static partial Regex SanPattern();

    public static ParsedChessGame Parse(string value)
    {
        if (value.Length > 20_000 || string.IsNullOrWhiteSpace(value) || value.Contains('\0'))
            throw new ApiError("invalid_pgn");
        var pgn = value.Trim();
        var text = pgn.Replace("\r\n", "\n").Replace('\r', '\n')
            .Replace("\\\n", "\n").Replace("\\.", ".").Replace("\\:", ":");
        if (text.EndsWith('\\')) text = text[..^1];

        var tags = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var headerEnd = 0;
        foreach (Match tag in TagPattern().Matches(text))
        {
            if (!text.AsSpan(headerEnd, tag.Index - headerEnd).Trim().IsEmpty) break;
            if (!tags.TryAdd(tag.Groups["name"].Value, tag.Groups["value"].Value.Replace("\\\"", "\"").Replace("\\\\", "\\")))
                throw new ApiError("invalid_pgn");
            headerEnd = tag.Index + tag.Length;
        }

        if (tags.TryGetValue("Variant", out var variant) && variant is not ("Standard" or "Chess" or "From Position"))
            throw new ApiError("invalid_pgn");
        var board = new ChessBoard();
        if (tags.TryGetValue("FEN", out var fen))
        {
            try
            {
                if (!ChessBoard.TryLoadFromFen(fen, out var setup) || setup is null)
                    throw new ApiError("invalid_pgn");
                board = setup;
            }
            catch (Exception error) when (error is ChessArgumentException or ArgumentException or FormatException or OverflowException)
            {
                throw new ApiError("invalid_pgn");
            }
        }
        var moves = new List<ChessMoveDto>();
        string? result = null;
        var depth = 0;
        foreach (Match match in TokenPattern().Matches(text, headerEnd))
        {
            var token = match.Value;
            if (token[0] is '%' or ';' || token[0] == '{' && token.Length > 1 || token[0] == '$' && token.Length > 1) continue;
            if (token == "(") { depth++; continue; }
            if (token == ")" && depth > 0) { depth--; continue; }
            if (depth > 0) continue;
            if (result is not null) throw new ApiError("invalid_pgn");
            if (IsResult(token)) { result = token; continue; }

            var san = MoveNumber().Replace(token, "").TrimEnd('!', '?');
            if (san.Length == 0 && MoveNumber().IsMatch(token)) continue;
            if (san.StartsWith("0-0", StringComparison.Ordinal)) san = san.Replace('0', 'O');
            if (moves.Count >= MaximumPlies) throw new ApiError("pgn_too_long");
            var before = board.ToFen();
            var fields = before.Split(' ');
            if (!SanPattern().IsMatch(san) || !TryPlay(board, san, out var move))
                throw new ApiError("invalid_pgn");
            moves.Add(new ChessMoveDto(moves.Count + 1, int.Parse(fields[5], CultureInfo.InvariantCulture),
                fields[1] == "w" ? "white" : "black", move.San ?? san, before, board.ToFen(),
                move.OriginalPosition.ToString(), move.NewPosition.ToString()));
        }

        var taggedResult = tags.GetValueOrDefault("Result");
        if (depth != 0 || moves.Count == 0 || taggedResult is not null
            && (!IsResult(taggedResult) || result is not null && result != taggedResult))
            throw new ApiError("invalid_pgn");
        return new(pgn, result ?? taggedResult ?? "*", tags, moves.ToArray());
    }

    public static string[] LegalMoves(ChessMoveDto position)
    {
        var board = ChessBoard.LoadFromFen(position.BeforeFen);
        return board.Moves(allowAmbiguousCastle: false, generateSan: true)
            .Select(move => move.San).OfType<string>().Append(position.San)
            .Distinct(StringComparer.Ordinal).ToArray();
    }

    private static bool TryPlay(ChessBoard board, string san, out Move move)
    {
        try
        {
            if (board.TryParseFromSan(san, out var candidate, resetSan: true) && candidate is not null && board.Move(candidate))
            {
                move = candidate;
                return true;
            }
        }
        catch (Exception error) when (error is ChessArgumentException or ChessGameEndedException or ChessInvalidMoveException or ChessPieceNotFoundException)
        {
            // PGN and model suggestions are external inputs.
        }

        move = default!;
        return false;
    }

    private static bool IsResult(string token) => token is "1-0" or "0-1" or "1/2-1/2" or "*";
}
