using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ExpenseTracker.Api.Features.Chess;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
    private const string ChessPgn = """
        [Event "Live Chess"]\
        [Site "Chess.com"]\
        [Date "2026.12.07"]\
        [White "WhitePlayer"]\
        [Black "BlackPlayer"]\
        [Result "1/2-1/2"]\
        [Link "https\://www\.chess.com/live/game/188975622992?move=0"]\
        \
        1\. e4 e5 2. d4 d5 3. dxe5 dxe4 4. Qxd8+ Kxd8 5. Bg5+ f6 6. exf6 gxf6 7. Bf4 Bh6\
        8\. Bxh6 Nxh6 9. Nc3 f5 10. O-O-O+ Ke8 11. Nd5 Kd7 12. Nxc7+ Kxc7 13. Rd5 Nc6 14.\
        Bb5 Bd7 15. Ne2 a6 16. Ba4 b5 17. Bb3 Nb4 18. Rhd1 Nxd5 19. Bxd5 Rhg8 20. Bxa8\
        Rxg2 21. Nf4 Rxf2 22. Nd5+ Kd6 23. Nf6+ Ke7 24. Nxd7 Rxh2 25. Nc5 a5 26. Rd7+\
        Kf6 27. Rxh7 Ng4 28. Rxh2 Nxh2 29. Nd7+ Kg5 30. a3 e3 31. Kd1 f4 32. Ke2 Kg4 33.\
        Ne5+ Kf5 34. Nd3 Kg4 35. b4 axb4 36. axb4 f3+ 37. Kxe3 Kg3 38. Nb2 f2 39. Ke2\
        f1=Q+ 40. Kd2 Qf4+ 41. Kc3 Qc7+ 42. Kb3 Nf3 43. Be4 Nd2+ 44. Ka3 Nxe4 45. Kb3\
        Qc3+ 46. Ka2 Qxb4 47. Nd3 Qc3 48. Kb1 b4 49. Nc1 Kf3 50. Na2 b3 51. Nxc3 Nxc3+\
        52\. Kb2 bxc2 53. Kxc2 1/2-1/2
        """;

    [Fact]
    public void ChessImportReplaysEscapedChessComExport()
    {
        var parsed = PgnParser.Parse(ChessPgn);
        Assert.Equal(105, parsed.Moves.Length);
        Assert.Equal("1/2-1/2", parsed.Result);
        Assert.Equal("WhitePlayer", parsed.Tag("White", 120));
        Assert.Equal(("e2", "e4"), (parsed.Moves[0].From, parsed.Moves[0].To));
        Assert.Equal("O-O-O+", parsed.Moves[18].San);
        Assert.Equal("Kxc2", parsed.Moves[^1].San);
        Assert.Equal("e1c1", Stockfish.Uci(parsed.Moves[18]));
        Assert.Contains(parsed.Moves, move => Stockfish.Uci(move) == "f2f1q");
        Assert.Throws<ApiError>(() => PgnParser.Parse("1. e4 e5 2. Qxe8#"));
        Assert.Throws<ApiError>(() => PgnParser.Parse("1. e4 1-0 1. d4 0-1"));
    }

    [Fact]
    public void ChessDescriptionFactsUseThePlayersSideWithoutNamesOrMoves()
    {
        var parsed = PgnParser.Parse(ChessPgn);
        var line = new ChessEngineLine(["e4"], "e2", "e4", parsed.Moves[0].AfterFen);
        var moves = parsed.Moves.Select(move => new ChessEngineMove(move.Ply, new ChessEvaluation(0, null, null, 70),
            new ChessEvaluation(0, null, null, 70), 0, 100, "best", line)).ToArray();
        var analysis = new ChessEngineAnalysis("Stockfish test", 1, moves, new(91, 1, 0, 2), new(83, 4, 3, 2), [24, 76]);

        var black = JsonSerializer.Serialize(ChessService.DescriptionFacts(analysis, "0-1", "black"), ChessService.JsonOptions);
        using var json = JsonDocument.Parse(black);
        Assert.Equal("win", json.RootElement.GetProperty("result").GetString());
        Assert.Equal(53, json.RootElement.GetProperty("fullMoves").GetInt32());
        Assert.Equal(83, json.RootElement.GetProperty("player").GetProperty("accuracy").GetDouble());
        // Chances are turned to the player's side and sampled, never one point per move.
        var chances = json.RootElement.GetProperty("chances").EnumerateArray().Select(x => x.GetDouble()).ToArray();
        Assert.InRange(chances.Length, 2, 17);
        Assert.All(chances, value => Assert.Equal(30, value));
        Assert.DoesNotContain("e4", black, StringComparison.Ordinal);
        Assert.DoesNotContain("WhitePlayer", black, StringComparison.Ordinal);

        var neutral = ChessService.DescriptionFacts(analysis, "1/2-1/2", null);
        Assert.Contains("\"result\":\"draw\"", JsonSerializer.Serialize(neutral, ChessService.JsonOptions));
    }

    [PostgresFact]
    public async Task ChessExplanationsCoverOnlyOwnMovesAndAreCached()
    {
        var calls = 0;
        var requests = new List<string>();
        await using var factory = await Factory(services =>
            services.AddHttpClient<Sub2Api>().ConfigurePrimaryHttpMessageHandler(() => new AiHandler(async request =>
            {
                calls++;
                requests.Add(await request.Content!.ReadAsStringAsync());
                var content = JsonSerializer.Serialize(new { explanation = $"Пояснення {calls}." });
                return new(HttpStatusCode.OK)
                {
                    Content = JsonContent.Create(new { choices = new[] { new { finish_reason = "stop", message = new { content } } } })
                };
            })));
        // Fake credentials only: requests go to the in-memory handler above.
        var config = factory.Services.GetRequiredService<IConfiguration>();
        config["Sub2Api:BaseUrl"] = "https://sub2api.invalid/v1";
        config["Sub2Api:ApiKey"] = "synthetic-key";
        config["Sub2Api:Model"] = "synthetic-model";

        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var owner = await Browser(factory, telegramId);
        using var stranger = await Browser(factory, telegramId + 1);
        var parsed = PgnParser.Parse("""
            [White "MeHere"]
            [Black "Opponent"]

            1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0
            """);
        var evaluation = new ChessEvaluation(30, null, null, 52.8);
        var review = parsed.Moves.Select(move => new ChessEngineMove(move.Ply, evaluation, evaluation,
            move.Ply == 3 ? 12 : 0, move.Ply == 3 ? 60 : 100, move.Ply == 3 ? "mistake" : "best",
            new ChessEngineLine(["Nf3"], "g1", "f3", move.AfterFen, null, ["g1f3"]))).ToArray();
        var gameId = Guid.NewGuid();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<Database>();
            var user = await db.Users.SingleAsync(x => x.TelegramId == telegramId);
            db.ChessGames.Add(new ChessGame
            {
                Id = gameId,
                UserId = user.Id,
                RequestId = Guid.NewGuid(),
                Pgn = parsed.Pgn,
                MovesJson = JsonSerializer.Serialize(parsed.Moves, ChessService.JsonOptions),
                MoveCount = parsed.Moves.Length,
                White = "MeHere",
                Black = "Opponent",
                Result = parsed.Result,
                Status = "ready",
                AnalysisJson = JsonSerializer.Serialize(new ChessEngineAnalysis("Stockfish test", 1, review,
                    new(80, 0, 1, 0), new(90, 0, 0, 0), [3]), ChessService.JsonOptions),
                CreatedAt = DateTimeOffset.UtcNow
            });
            await db.SaveChangesAsync();
        }

        var path = $"/api/chess/games/{gameId}/explanations";
        async Task<string?> Code(HttpResponseMessage response) =>
            (await response.Content.ReadFromJsonAsync<JsonElement>()).TryGetProperty("code", out var code) ? code.GetString() : null;

        using (var unknown = await owner.PostAsJsonAsync(path, new ExplainChessMoveRequest(1)))
        {
            Assert.Equal(HttpStatusCode.Conflict, unknown.StatusCode);
            Assert.Equal("chess_side_unknown", await Code(unknown));
        }
        var profile = await owner.GetFromJsonAsync<ProfileDto>("/api/profile") ?? throw new InvalidOperationException();
        (await owner.PutAsJsonAsync("/api/profile", new PreferencesRequest(profile.Language, profile.Theme, profile.TimeZone,
            profile.Currency, true, profile.Version, ChessUsername: "mehere"))).EnsureSuccessStatusCode();

        using (var opponent = await owner.PostAsJsonAsync(path, new ExplainChessMoveRequest(2)))
            Assert.Equal(HttpStatusCode.Forbidden, opponent.StatusCode);
        // The engine's own move has nothing to compare against.
        using (var bestPlayed = await owner.PostAsJsonAsync(path, new ExplainChessMoveRequest(1)))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, bestPlayed.StatusCode);
            Assert.Equal("chess_best_played", await Code(bestPlayed));
        }
        Assert.Equal(HttpStatusCode.NotFound,
            (await stranger.PostAsJsonAsync(path, new ExplainChessMoveRequest(3))).StatusCode);
        Assert.Equal(0, calls);

        var explanation = await (await owner.PostAsJsonAsync(path, new ExplainChessMoveRequest(3)))
            .Content.ReadFromJsonAsync<ChessExplanationDto>();
        Assert.Equal(new ChessExplanationDto(3, "Пояснення 1."), explanation);
        var again = await (await owner.PostAsJsonAsync(path, new ExplainChessMoveRequest(3)))
            .Content.ReadFromJsonAsync<ChessExplanationDto>();
        Assert.Equal(explanation, again);
        Assert.Equal(1, calls);

        Assert.All(requests, body =>
        {
            Assert.DoesNotContain("MeHere", body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("Opponent", body, StringComparison.Ordinal);
            Assert.Contains(parsed.Moves[2].BeforeFen, body);
        });
        var game = await owner.GetFromJsonAsync<ChessGameDto>($"/api/chess/games/{gameId}") ?? throw new InvalidOperationException();
        Assert.Equal([new ChessExplanationDto(3, "Пояснення 1.")], game.Explanations);

        // Deleting is owner-only and removes the stored notes with the game.
        var gamePath = $"/api/chess/games/{gameId}";
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.DeleteAsync(gamePath)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(gamePath)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync(gamePath)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.DeleteAsync(gamePath)).StatusCode);
        Assert.Empty((await owner.GetFromJsonAsync<ChessGamePage>("/api/chess/games"))!.Items);
        await using (var scope = factory.Services.CreateAsyncScope())
            Assert.False(await scope.ServiceProvider.GetRequiredService<Database>().ChessExplanations
                .AnyAsync(x => x.GameId == gameId));
    }

    [StockfishPostgresFact]
    public async Task ChessAnalysisIsPrivateDurableAndRetryable()
    {
        var config = new ConfigurationManager { ["Stockfish:Port"] = "0" };
        await using var factory = await Factory(services => services.AddSingleton(new Stockfish(config)));
        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var owner = await Browser(factory, telegramId);
        using var stranger = await Browser(factory, telegramId + 1);
        const string games = "/api/chess/games";
        var input = new CreateChessGameRequest(ChessPgn, Guid.NewGuid());
        using var saved = await owner.PostAsJsonAsync(games, input);
        saved.EnsureSuccessStatusCode();
        var game = Assert.IsType<ChessGameDto>(await saved.Content.ReadFromJsonAsync<ChessGameDto>());
        var path = games + "/" + game.Game.Id;
        Assert.Equal("queued", game.Game.Status);
        Assert.Equal(105, game.Game.MoveCount);
        Assert.Null(game.Analysis);
        using var replay = await owner.PostAsJsonAsync(games, input);
        Assert.Equal(game.Game.Id, (await replay.Content.ReadFromJsonAsync<ChessGameDto>())?.Game.Id);
        Assert.Equal(HttpStatusCode.Conflict,
            (await owner.PostAsJsonAsync(games, input with { Pgn = "1. e4 *" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync(path)).StatusCode);
        Assert.Empty((await stranger.GetFromJsonAsync<ChessGamePage>(games))!.Items);
        Assert.Equal(HttpStatusCode.NotFound,
            (await stranger.PostAsJsonAsync(path + "/analysis", new RetryChessAnalysisRequest(1))).StatusCode);

        var failed = await Finish();
        Assert.Equal("failed", failed.Game.Status);
        Assert.Equal("chess_engine_unavailable", failed.ErrorCode);
        Assert.Equal(ChessPgn, failed.Pgn);
        config["Stockfish:Port"] = Environment.GetEnvironmentVariable("CHESS_TEST_STOCKFISH_PORT");

        var retry = new RetryChessAnalysisRequest(failed.Version);
        (await owner.PostAsJsonAsync(path + "/analysis", retry)).EnsureSuccessStatusCode();
        (await owner.PostAsJsonAsync(path + "/analysis", retry)).EnsureSuccessStatusCode();
        var ready = await Finish();
        Assert.Equal("ready", ready.Game.Status);
        var analysis = Assert.IsType<ChessEngineAnalysis>(ready.Analysis);
        Assert.StartsWith("Stockfish", analysis.Engine);
        Assert.Equal(105, analysis.Moves.Length);
        Assert.Equal(Enumerable.Range(1, 105), analysis.Moves.Select(move => move.Ply));
        Assert.All(analysis.Moves, move =>
        {
            var line = move.Recommendation;
            Assert.Single(line.Moves);
            Assert.Null(line.Steps);
            Assert.NotNull(line.LegalMoves);
            Assert.Contains(line.LegalMoves, choice => choice.StartsWith(line.From + line.To, StringComparison.Ordinal));
        });
        Assert.Equal(0, analysis.Moves[^1].After.Centipawns);
        Assert.InRange(analysis.White.Accuracy ?? -1, 0, 100);
        Assert.InRange(analysis.Black.Accuracy ?? -1, 0, 100);
        Assert.NotEmpty(analysis.KeyPlies);
        Assert.Single((await owner.GetFromJsonAsync<ChessGamePage>(games))!.Items);

        async Task<ChessGameDto> Finish()
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(3));
            while (true)
            {
                var current = Assert.IsType<ChessGameDto>(await owner.GetFromJsonAsync<ChessGameDto>(path, timeout.Token));
                if (current.Game.Status is "ready" or "failed") return current;
                await Task.Delay(1000, timeout.Token);
            }
        }
    }

}

public sealed class StockfishPostgresFactAttribute : FactAttribute
{
    public StockfishPostgresFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("EXPENSE_TEST_DATABASE"))
            || !int.TryParse(Environment.GetEnvironmentVariable("CHESS_TEST_STOCKFISH_PORT"), out _))
            Skip = "Set EXPENSE_TEST_DATABASE and CHESS_TEST_STOCKFISH_PORT for the Stockfish integration test";
    }
}
