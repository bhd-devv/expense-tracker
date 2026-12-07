using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ExpenseTracker.Api.Features.Chess;
using ExpenseTracker.Api.Infrastructure;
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
        Assert.Contains("d4", PgnParser.LegalMoves(parsed.Moves[0]));
        Assert.Empty(PgnParser.LegalMoves(parsed.Moves[0]).Intersect(["e5", "Qe8"]));
        Assert.Throws<ApiError>(() => PgnParser.Parse("1. e4 e5 2. Qxe8#"));
        Assert.Throws<ApiError>(() => PgnParser.Parse("1. e4 1-0 1. d4 0-1"));
    }

    [PostgresFact]
    public async Task ChessAnalysisIsPrivateDurableAndRetryable()
    {
        using var provider = new ChessProvider();
        using var http = new HttpClient(provider, disposeHandler: false);
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Sub2Api:BaseUrl"] = "https://chess.test/v1",
            ["Sub2Api:ApiKey"] = "test-key",
            ["Sub2Api:Model"] = "gpt-6.2-sol"
        }).Build();
        await using var factory = await Factory(services => services.AddScoped(_ => new Sub2Api(http, config)));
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
        Assert.Equal("chess_ai_invalid_response", failed.ErrorCode);
        Assert.Equal(ChessPgn, failed.Pgn);
        provider.ReturnIllegalMove = false;

        var retry = new RetryChessAnalysisRequest(failed.Version);
        (await owner.PostAsJsonAsync(path + "/analysis", retry)).EnsureSuccessStatusCode();
        (await owner.PostAsJsonAsync(path + "/analysis", retry)).EnsureSuccessStatusCode();
        var ready = await Finish();
        Assert.Equal("ready", ready.Game.Status);
        var analysis = Assert.IsType<ChessAnalysisDto>(ready.Analysis);
        Assert.Equal(105, analysis.Moves.Length);
        Assert.Equal("e4", analysis.Moves[0].BestMove);
        Assert.Equal("Kxc2", analysis.Moves[^1].BestMove);
        Assert.Equal(8, provider.Calls);
        Assert.Single((await owner.GetFromJsonAsync<ChessGamePage>(games))!.Items);

        async Task<ChessGameDto> Finish()
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
            while (true)
            {
                var current = Assert.IsType<ChessGameDto>(await owner.GetFromJsonAsync<ChessGameDto>(path, timeout.Token));
                if (current.Game.Status is "ready" or "failed") return current;
                await Task.Delay(150, timeout.Token);
            }
        }
    }

    private sealed class ChessProvider : HttpMessageHandler
    {
        private int calls;
        public int Calls => Volatile.Read(ref calls);
        public volatile bool ReturnIllegalMove = true;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Interlocked.Increment(ref calls);
            Assert.Equal("https://chess.test/v1/chat/completions", request.RequestUri?.AbsoluteUri);
            Assert.Equal("Bearer", request.Headers.Authorization?.Scheme);
            Assert.Equal("test-key", request.Headers.Authorization?.Parameter);
            using var body = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(ct));
            Assert.Equal("gpt-6.2-sol", body.RootElement.GetProperty("model").GetString());
            var input = body.RootElement.GetProperty("messages")[1].GetProperty("content").GetString()!;
            Assert.DoesNotContain("WhitePlayer", input);
            Assert.DoesNotContain("Chess.com", input);
            using var data = JsonDocument.Parse(input);
            var result = data.RootElement.ValueKind == JsonValueKind.Array
                ? JsonSerializer.Serialize(new
                {
                    moves = data.RootElement.EnumerateArray().Select(move => new
                    {
                        ply = move.GetProperty("ply").GetInt32(),
                        quality = "good",
                        explanation = "Контроль поля.",
                        bestMove = ReturnIllegalMove ? "Qe8" : move.GetProperty("played").GetString()
                    })
                })
                : """{"summary":"Нічия.","turningPoint":"53. Kxc2.","trainingPlan":["Тренуйте тактику.","Перевіряйте загрози."]}""";
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = JsonContent.Create(new { choices = new[] { new { finish_reason = "stop", message = new { content = result } } } })
            };
        }
    }
}
