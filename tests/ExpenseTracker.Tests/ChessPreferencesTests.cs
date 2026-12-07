using System.Net;
using System.Net.Http.Json;
using ExpenseTracker.Api.Features.Users;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
    [PostgresFact]
    public async Task ChessUsernamePersistsAcrossSessionsAndOtherPreferenceUpdates()
    {
        await using var factory = await Factory();
        var telegramId = Random.Shared.NextInt64(1, long.MaxValue);
        using var browser = await Browser(factory, telegramId);
        var profile = await browser.GetFromJsonAsync<ProfileDto>("/api/profile") ?? throw new InvalidOperationException();
        Assert.Null(profile.ChessUsername);
        var input = new PreferencesRequest(profile.Language, profile.Theme, profile.TimeZone, profile.Currency,
            profile.AiConsent, profile.Version);

        using var invalid = await browser.PutAsJsonAsync("/api/profile", input with { ChessUsername = new string('a', 121) });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, invalid.StatusCode);

        using var saved = await browser.PutAsJsonAsync("/api/profile", input with { ChessUsername = "  HoHlodron  " });
        saved.EnsureSuccessStatusCode();
        var updated = await saved.Content.ReadFromJsonAsync<ProfileDto>() ?? throw new InvalidOperationException();
        Assert.Equal("HoHlodron", updated.ChessUsername);

        using var secondBrowser = await Browser(factory, telegramId);
        using var otherPreferences = await secondBrowser.PutAsJsonAsync("/api/profile", input with
        {
            Version = updated.Version,
            Theme = "dark"
        });
        otherPreferences.EnsureSuccessStatusCode();
        var latest = await browser.GetFromJsonAsync<ProfileDto>("/api/profile") ?? throw new InvalidOperationException();
        Assert.Equal("HoHlodron", latest.ChessUsername);
        Assert.Equal("dark", latest.Theme);

        using var cleared = await browser.PutAsJsonAsync("/api/profile", input with
        {
            Version = latest.Version,
            Theme = latest.Theme,
            ChessUsername = ""
        });
        cleared.EnsureSuccessStatusCode();
        var afterClear = await secondBrowser.GetFromJsonAsync<ProfileDto>("/api/profile") ?? throw new InvalidOperationException();
        Assert.Null(afterClear.ChessUsername);
    }
}
