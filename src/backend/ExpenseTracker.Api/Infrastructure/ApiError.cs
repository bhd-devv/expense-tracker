using System.Globalization;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Infrastructure;

public sealed class ApiError(string code, int status = 422) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

public sealed class Errors(IProblemDetailsService problems, ILogger<Errors> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        var (code, status) = exception switch
        {
            ApiError error => (error.Code, error.Status),
            DbUpdateConcurrencyException => ("conflict", 409),
            BadHttpRequestException => ("invalid_request", 400),
            _ => ("server_error", 500)
        };
        logger.Log(status >= 500 ? LogLevel.Error : LogLevel.Warning,
            "Request failed code={Code} status={Status} failure={Failure}",
            code, status, System.Text.Json.JsonSerializer.Serialize(SafeError.Describe(exception)));
        context.Response.StatusCode = status;
        return await problems.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = context,
            ProblemDetails = new() { Title = code, Status = status, Extensions = { ["code"] = code, ["requestId"] = context.TraceIdentifier } }
        });
    }
}

public static class Rules
{
    public static readonly string[] Currencies = ["UAH", "USD", "EUR", "GBP", "PLN", "JPY"];

    public static string Text(string? value, int max = 500)
    {
        var text = value?.Trim() ?? "";
        if (text.Length is 0 || text.Length > max) throw new ApiError("invalid_text");
        return text;
    }

    public static decimal Amount(string value, string currency)
    {
        if (!Currencies.Contains(currency)) throw new ApiError("invalid_currency");
        // Changing the display currency must preserve fractional amounts.
        const int digits = 2;
        if (!decimal.TryParse(value, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var amount)
            || amount <= 0 || amount > 9999999999999999m || decimal.Round(amount, digits) != amount)
            throw new ApiError("invalid_amount");
        return amount;
    }

    public static string Money(decimal value) => value.ToString("0.####", CultureInfo.InvariantCulture);
    public static DateOnly Today(User user, TimeProvider clock) => Today(user, clock.GetUtcNow());
    public static DateOnly Today(User user, DateTimeOffset now) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById(user.TimeZone)).DateTime);

    public static (DateOnly From, DateOnly To) MonthBounds(DateOnly date) =>
        (new(date.Year, date.Month, 1), new(date.Year, date.Month, DateTime.DaysInMonth(date.Year, date.Month)));
}
