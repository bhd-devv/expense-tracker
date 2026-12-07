using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Users;

public sealed record ProfileDto(Guid Id, string Language, string Theme, string TimeZone, string Currency,
    bool AiConsent, int Version, DateOnly Today, string InputMode = "ai", string? ChessUsername = null);
public sealed record PreferencesRequest(string Language, string Theme, string TimeZone, string Currency,
    bool AiConsent, int Version, string? InputMode = null, string? ChessUsername = null);

public sealed class UserService(Database db, TimeProvider clock, ILogger<UserService>? logger = null)
{
    internal const int ChessUsernameMaxLength = 120;

    public async Task<User> GetOrCreate(long telegramId, string? language, CancellationToken ct)
    {
        if (telegramId <= 0) throw new ApiError("unauthorized", 401);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock({telegramId})", ct);
        var user = await db.Users.SingleOrDefaultAsync(x => x.TelegramId == telegramId, ct);
        var created = user is null;
        if (user is null)
        {
            var english = language?.StartsWith("en", StringComparison.OrdinalIgnoreCase) == true;
            user = new User { TelegramId = telegramId, Language = english ? "en" : "uk" };
            var expenseCategory = new Category { UserId = user.Id, Code = "food", Name = "Їжа та напої" };
            var incomeCategory = new IncomeCategory
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                Name = english ? "Salary" : "Зарплата",
                Icon = "banknote"
            };
            var now = clock.GetUtcNow();
            var date = Rules.Today(user, now);
            db.AddRange(user, expenseCategory, incomeCategory,
                new Expense
                {
                    Id = Guid.NewGuid(),
                    UserId = user.Id,
                    CategoryId = expenseCategory.Id,
                    Amount = 85m,
                    Currency = user.Currency,
                    Description = english ? "Example: coffee" : "Приклад: кава",
                    Date = date,
                    Source = "starter",
                    CreatedAt = now
                },
                new Income
                {
                    Id = Guid.NewGuid(),
                    UserId = user.Id,
                    CategoryId = incomeCategory.Id,
                    Amount = 1000m,
                    Description = english ? "Example: salary" : "Приклад: зарплата",
                    Date = date,
                    CreatedAt = now
                });
            await db.SaveChangesAsync(ct);
        }
        await transaction.CommitAsync(ct);
        if (created) logger?.LogInformation("User created userId={UserId}", user.Id);
        return user;
    }

    public async Task<User> Current(HttpContext context, CancellationToken ct)
    {
        if (!Guid.TryParse(context.User.FindFirst("user_id")?.Value, out var userId)) throw new ApiError("unauthorized", 401);
        return await db.Users.SingleOrDefaultAsync(x => x.Id == userId, ct) ?? throw new ApiError("unauthorized", 401);
    }

    public ProfileDto View(User user) => new(user.Id, user.Language, user.Theme, user.TimeZone,
        user.Currency, user.AiConsent, user.Version, Rules.Today(user, clock), user.InputMode, user.ChessUsername);

    public async Task<ProfileDto> Update(User user, PreferencesRequest input, CancellationToken ct)
    {
        if (input.Version != user.Version) throw new ApiError("conflict", 409);
        if (input.Language is not ("uk" or "en") || input.Theme is not ("auto" or "light" or "lavender" or "aurora" or "dark")
            || !Rules.Currencies.Contains(input.Currency)
            || input.InputMode is not (null or "manual" or "ai")) throw new ApiError("invalid_preferences");
        if (!TimeZoneInfo.TryFindSystemTimeZoneById(input.TimeZone, out _)) throw new ApiError("invalid_timezone");
        var chessUsername = input.ChessUsername?.Trim();
        if (chessUsername != null && (chessUsername.Length > ChessUsernameMaxLength || chessUsername.Any(char.IsControl)))
            throw new ApiError("invalid_chess_username");
        if (chessUsername != null) user.ChessUsername = chessUsername.Length == 0 ? null : chessUsername;
        user.Language = input.Language;
        user.Theme = input.Theme;
        user.TimeZone = input.TimeZone;
        user.Currency = input.Currency;
        user.AiConsent = input.AiConsent;
        user.InputMode = input.InputMode ?? user.InputMode;
        user.Version++;
        await db.SaveChangesAsync(ct);
        logger?.LogInformation("Preferences saved userId={UserId} version={Version}", user.Id, user.Version);
        return View(user);
    }
}
