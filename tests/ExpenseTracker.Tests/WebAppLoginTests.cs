using System.Net;
using System.Net.Http.Json;
using ExpenseTracker.Api.Features.Auth;
using ExpenseTracker.Api.Features.Users;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
    [PostgresFact]
    public async Task WebAppLoginCreatesASeparateSessionForTheSameTelegramUser()
    {
        await using var factory = await Factory();
        var id = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var telegram = await Browser(factory, id);
        using var installed = await AnonymousWebApp(factory);
        using var competitor = await AnonymousWebApp(factory);
        var profile = await telegram.GetFromJsonAsync<ProfileDto>("/api/auth/me") ?? throw new InvalidOperationException();
        var proof = new LoginRequest(SecurityTests.Proof(id, DateTimeOffset.UtcNow));
        Assert.Equal(HttpStatusCode.Unauthorized, (await installed.PostAsJsonAsync("/api/auth/web-app/code", proof)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await telegram.PostAsJsonAsync("/api/auth/web-app/code", new LoginRequest(SecurityTests.Proof(id + 1, DateTimeOffset.UtcNow)))).StatusCode);

        var code = await IssueWebAppCode(telegram, proof);
        Assert.Equal(HttpStatusCode.Conflict, (await telegram.PostAsJsonAsync("/api/auth/web-app/login", new WebAppSignInRequest(code.Code))).StatusCode);
        using var noCsrf = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        noCsrf.DefaultRequestHeaders.Add("Origin", "https://localhost");
        Assert.Equal(HttpStatusCode.Forbidden, (await noCsrf.PostAsJsonAsync("/api/auth/web-app/login", new WebAppSignInRequest(code.Code))).StatusCode);

        var attempts = await Task.WhenAll(new[] { installed, competitor }
            .Select(client => client.PostAsJsonAsync("/api/auth/web-app/login", new WebAppSignInRequest(code.Code.ToLowerInvariant()))));
        var successful = Assert.Single(attempts, response => response.StatusCode == HttpStatusCode.OK);
        Assert.Single(attempts, response => response.StatusCode == HttpStatusCode.Unauthorized);
        var winner = attempts[0] == successful ? installed : competitor;
        Assert.Equal(profile.Id, (await winner.GetFromJsonAsync<ProfileDto>("/api/auth/me"))?.Id);
        await Csrf(winner);
        Assert.Equal(HttpStatusCode.NoContent, (await winner.PostAsync("/api/auth/logout", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await winner.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(profile.Id, (await telegram.GetFromJsonAsync<ProfileDto>("/api/auth/me"))?.Id);
    }

    [PostgresFact]
    public async Task WebAppLoginRejectsReplacedAndExpiredCodesAndRequiresFreshTelegramProof()
    {
        var clock = new Clock { Now = DateTimeOffset.UtcNow };
        await using var factory = await Factory(services => services.AddSingleton<TimeProvider>(clock));
        var id = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var telegram = await Browser(factory, id, clock.Now);
        using var installed = await AnonymousWebApp(factory);
        var proof = new LoginRequest(SecurityTests.Proof(id, clock.Now));
        var replaced = await IssueWebAppCode(telegram, proof);
        var current = await IssueWebAppCode(telegram, proof);
        Assert.Equal(clock.Now.AddMinutes(5), current.ExpiresAt);
        Assert.Equal(HttpStatusCode.Unauthorized, (await installed.PostAsJsonAsync("/api/auth/web-app/login", new WebAppSignInRequest(replaced.Code))).StatusCode);
        clock.Now = current.ExpiresAt.AddSeconds(1);
        Assert.Equal(HttpStatusCode.Unauthorized, (await installed.PostAsJsonAsync("/api/auth/web-app/login", new WebAppSignInRequest(current.Code))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await telegram.PostAsJsonAsync("/api/auth/web-app/code", proof)).StatusCode);
    }

    [PostgresFact]
    public async Task WebAppLoginSessionRenewsAfterEachUseButExpiresAfterInactivityOrThirtyDays()
    {
        var startedAt = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        var clock = new Clock { Now = startedAt };
        await using var factory = await Factory(services =>
        {
            services.AddSingleton<TimeProvider>(clock);
            services.PostConfigure<CookieAuthenticationOptions>(CookieAuthenticationDefaults.AuthenticationScheme,
                options => options.TimeProvider = clock);
        });
        var id = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var telegram = await Browser(factory, id, startedAt);
        using var regularWebApp = await AnonymousWebApp(factory);
        using var idleWebApp = await AnonymousWebApp(factory);
        var proof = new LoginRequest(SecurityTests.Proof(id, startedAt));
        foreach (var installed in new[] { regularWebApp, idleWebApp })
        {
            var code = await IssueWebAppCode(telegram, proof);
            (await installed.PostAsJsonAsync("/api/auth/web-app/login", new WebAppSignInRequest(code.Code))).EnsureSuccessStatusCode();
        }

        const string sessionPath = "/api/auth/me";
        clock.Now = startedAt.AddHours(1);
        (await regularWebApp.GetAsync(sessionPath)).EnsureSuccessStatusCode();
        clock.Now = startedAt.AddHours(37);
        (await regularWebApp.GetAsync(sessionPath)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Unauthorized, (await idleWebApp.GetAsync(sessionPath)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await telegram.GetAsync(sessionPath)).StatusCode);

        var absoluteExpiry = startedAt.AddDays(30);
        while (clock.Now.AddHours(36) < absoluteExpiry)
        {
            clock.Now = clock.Now.AddHours(36);
            (await regularWebApp.GetAsync(sessionPath)).EnsureSuccessStatusCode();
        }
        clock.Now = absoluteExpiry.AddSeconds(-1);
        (await regularWebApp.GetAsync(sessionPath)).EnsureSuccessStatusCode();
        clock.Now = absoluteExpiry;
        Assert.Equal(HttpStatusCode.Unauthorized, (await regularWebApp.GetAsync(sessionPath)).StatusCode);
    }

    private static async Task<HttpClient> AnonymousWebApp(WebApplicationFactory<Program> factory)
    {
        var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        client.DefaultRequestHeaders.Add("Origin", "https://localhost");
        await Csrf(client);
        return client;
    }

    private static async Task<WebAppLoginCodeDto> IssueWebAppCode(HttpClient telegram, LoginRequest proof)
    {
        using var response = await telegram.PostAsJsonAsync("/api/auth/web-app/code", proof);
        response.EnsureSuccessStatusCode();
        Assert.True(response.Headers.CacheControl?.NoStore);
        return await response.Content.ReadFromJsonAsync<WebAppLoginCodeDto>() ?? throw new InvalidOperationException();
    }
}
