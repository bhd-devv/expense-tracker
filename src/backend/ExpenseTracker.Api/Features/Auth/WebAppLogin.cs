using System.Security.Cryptography;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace ExpenseTracker.Api.Features.Auth;

public sealed class WebAppLoginCode
{
    public Guid UserId { get; set; }
    public string CodeHash { get; set; } = "";
    public DateTimeOffset ExpiresAt { get; set; }
}

public sealed record WebAppLoginCodeDto(string Code, DateTimeOffset ExpiresAt);
public sealed record WebAppSignInRequest(string Code);

internal static class WebAppLogin
{
    internal static void MapWebAppLogin(this WebApplication app)
    {
        app.MapPost("/api/auth/web-app/code", Issue).RequireAuthorization("Browser").RequireRateLimiting("auth");
        app.MapPost("/api/auth/web-app/login", Redeem).RequireRateLimiting("auth");
    }

    private static async Task<WebAppLoginCodeDto> Issue(LoginRequest input, HttpContext context, IConfiguration config,
        IOptions<TelegramValidationOptions> validation, Database db, UserService users, TimeProvider clock, CancellationToken ct)
    {
        var proof = AuthEndpoints.ValidateTelegram(input, config, clock, validation);
        var user = await users.Current(context, ct);
        if (proof.Id != user.TelegramId) throw new ApiError("telegram_account_mismatch", 403);

        var code = RandomNumberGenerator.GetBytes(16);
        var hash = Convert.ToHexString(SHA256.HashData(code));
        var expiresAt = clock.GetUtcNow().AddMinutes(5);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "WebAppLoginCodes" ("UserId", "CodeHash", "ExpiresAt") VALUES ({user.Id}, {hash}, {expiresAt})
            ON CONFLICT ("UserId") DO UPDATE SET "CodeHash" = EXCLUDED."CodeHash", "ExpiresAt" = EXCLUDED."ExpiresAt"
            """, ct);
        return new(Convert.ToHexString(code), expiresAt);
    }

    private static async Task<ProfileDto> Redeem(WebAppSignInRequest input, HttpContext context, Database db, UserService users,
        TimeProvider clock, CancellationToken ct)
    {
        if (context.User.Identity?.IsAuthenticated == true) throw new ApiError("web_app_already_signed_in", 409);

        var code = input.Code.Trim();
        if (code.Length != 32 || !code.All(Uri.IsHexDigit)) throw new ApiError("invalid_web_app_code", 401);
        var hash = Convert.ToHexString(SHA256.HashData(Convert.FromHexString(code)));
        var now = clock.GetUtcNow();
        var validCode = db.WebAppLoginCodes.Where(x => x.CodeHash == hash && x.ExpiresAt > now);
        var user = await (from pending in validCode
                          join owner in db.Users on pending.UserId equals owner.Id
                          select owner).AsNoTracking().SingleOrDefaultAsync(ct);
        if (user is null || await validCode.ExecuteDeleteAsync(ct) != 1) throw new ApiError("invalid_web_app_code", 401);

        await AuthEndpoints.SignIn(context, user, clock, installedWebApp: true);
        return users.View(user);
    }
}
