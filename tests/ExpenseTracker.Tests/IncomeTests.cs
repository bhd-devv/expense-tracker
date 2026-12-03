using System.Net;
using System.Net.Http.Json;
using ExpenseTracker.Api.Features.Catalogs;
using ExpenseTracker.Api.Features.ExpenseSharing;
using ExpenseTracker.Api.Features.Expenses;
using ExpenseTracker.Api.Features.Incomes;
using ExpenseTracker.Api.Features.Reports;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
    [PostgresFact]
    public async Task FinancialListsAndReportsSwitchAtLocalMonthBoundaryAndKeepRecords()
    {
        var clock = new Clock { Now = new(2026, 12, 31, 21, 59, 59, TimeSpan.Zero) };
        await using var factory = await Factory(services =>
        {
            services.AddSingleton<TimeProvider>(clock);
            services.Configure<CookieAuthenticationOptions>(CookieAuthenticationDefaults.AuthenticationScheme,
                options => options.TimeProvider = clock);
        });
        using var browser = await Browser(factory, Random.Shared.NextInt64(10_000_000_000, 90_000_000_000), clock.Now);
        var profile = (await browser.GetFromJsonAsync<ProfileDto>("/api/profile"))!;
        Assert.Equal(new DateOnly(2026, 12, 31), profile.Today);

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<Database>();
        var expenseCategory = await db.Categories.SingleAsync(x => x.UserId == profile.Id);
        var incomeCategory = await db.IncomeCategories.SingleAsync(x => x.UserId == profile.Id);
        var january = new DateOnly(2027, 1, 1);
        var expense = new Expense
        {
            Id = Guid.NewGuid(), UserId = profile.Id, CategoryId = expenseCategory.Id,
            Amount = 2m, Currency = "UAH", Description = "January expense", Date = january, CreatedAt = clock.Now
        };
        var income = new Income
        {
            Id = Guid.NewGuid(), UserId = profile.Id, CategoryId = incomeCategory.Id,
            Amount = 3m, Description = "January income", Date = january, CreatedAt = clock.Now
        };
        db.AddRange(expense, income);
        await db.SaveChangesAsync();

        Assert.Equal(profile.Today, Assert.Single((await browser.GetFromJsonAsync<ExpenseView>("/api/expense-view"))!.Page.Items).Date);
        Assert.Equal(profile.Today, Assert.Single((await browser.GetFromJsonAsync<IncomePage>("/api/incomes"))!.Items).Date);

        clock.Now = clock.Now.AddSeconds(1);
        Assert.Equal(january, (await browser.GetFromJsonAsync<ProfileDto>("/api/profile"))!.Today);
        const string wideFilter = "?from=2026-12-01&to=2027-02-01";
        var view = (await browser.GetFromJsonAsync<ExpenseView>("/api/expense-view" + wideFilter))!;
        Assert.Equal(expense.Id, Assert.Single(view.Page.Items).Id);
        Assert.Equal(new ReportTotal("UAH", "2", 1), Assert.Single(view.Report.Totals));
        Assert.Equal(expense.Id, Assert.Single((await browser.GetFromJsonAsync<ExpensePage>("/api/expenses" + wideFilter))!.Items).Id);
        Assert.Equal(view.Report.Totals, (await browser.GetFromJsonAsync<ReportDto>("/api/reports" + wideFilter))!.Totals);
        var incomes = (await browser.GetFromJsonAsync<IncomePage>("/api/incomes" + wideFilter))!;
        Assert.Equal(income.Id, Assert.Single(incomes.Items).Id);
        Assert.Equal("3", incomes.Total);
        Assert.Equal(new ReportTotal("UAH", "3", 1), Assert.Single((await browser.GetFromJsonAsync<ReportDto>("/api/income-reports" + wideFilter))!.Totals));
        Assert.Empty((await browser.GetFromJsonAsync<ExpensePage>("/api/expenses?to=2026-12-31"))!.Items);
        Assert.Empty((await browser.GetFromJsonAsync<IncomePage>("/api/incomes?to=2026-12-31"))!.Items);
        Assert.True(await db.Expenses.AnyAsync(x => x.UserId == profile.Id && x.Date == profile.Today));
        Assert.True(await db.Incomes.AnyAsync(x => x.UserId == profile.Id && x.Date == profile.Today && !x.Deleted));
    }

    [PostgresFact]
    public async Task IncomeReportsGroupAllFilteredRecordsExactlyAndRespectOwnershipAndDeletion()
    {
        await using var factory = await Factory();
        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var browser = await Browser(factory, telegramId);
        using var stranger = await Browser(factory, telegramId + 1);
        var profile = await browser.GetFromJsonAsync<ProfileDto>("/api/profile") ?? throw new InvalidOperationException();
        var (monthStart, monthEnd) = Rules.MonthBounds(profile.Today);
        var expenseReport = await browser.GetFromJsonAsync<ReportDto>("/api/reports") ?? throw new InvalidOperationException();
        var starter = Assert.Single((await browser.GetFromJsonAsync<IncomePage>("/api/incomes"))!.Items);
        (await browser.DeleteAsync($"/api/incomes/{starter.Id}?version={starter.Version}")).EnsureSuccessStatusCode();
        var empty = await browser.GetFromJsonAsync<ReportDto>("/api/income-reports") ?? throw new InvalidOperationException();
        Assert.Empty(empty.Totals);
        Assert.Empty(empty.Categories);

        static async Task<CatalogItemDto> Category(HttpClient client, string name)
        {
            var response = await client.PostAsJsonAsync("/api/income-categories", new IncomeCategoryRequest(Guid.NewGuid(), name, "tags", 0));
            response.EnsureSuccessStatusCode();
            return await response.Content.ReadFromJsonAsync<CatalogItemDto>() ?? throw new InvalidOperationException();
        }
        static async Task<IncomeDto> Add(HttpClient client, Guid categoryId, string amount, DateOnly date)
        {
            var response = await client.PostAsJsonAsync("/api/incomes", new CreateIncomeRequest(Guid.NewGuid(), amount, categoryId, "Report sample", date));
            response.EnsureSuccessStatusCode();
            return await response.Content.ReadFromJsonAsync<IncomeDto>() ?? throw new InvalidOperationException();
        }
        var salary = await Category(browser, "Salary");
        var bonus = await Category(browser, "Bonus");
        var privateCategory = await Category(stranger, "Private");
        var first = await Add(browser, salary.Id, "0.10", monthStart);
        for (var i = 0; i < 20; i++) await Add(browser, salary.Id, "0.10", monthEnd);
        await Add(browser, bonus.Id, "0.20", monthStart.AddDays(14));
        await Add(browser, salary.Id, "9", monthStart.AddDays(-1));
        await Add(browser, salary.Id, "9", monthEnd.AddDays(1));
        await Add(stranger, privateCategory.Id, "999", monthStart.AddDays(14));
        var deleted = await Add(browser, bonus.Id, "100", monthStart.AddDays(14));
        (await browser.DeleteAsync($"/api/incomes/{deleted.Id}?version={deleted.Version}")).EnsureSuccessStatusCode();

        var period = $"from={monthStart:yyyy-MM-dd}&to={monthEnd:yyyy-MM-dd}";
        var page = await browser.GetFromJsonAsync<IncomePage>($"/api/incomes?{period}") ?? throw new InvalidOperationException();
        Assert.Equal(20, page.Items.Count);
        Assert.True(page.HasMore);
        var report = await browser.GetFromJsonAsync<ReportDto>($"/api/income-reports?{period}") ?? throw new InvalidOperationException();
        Assert.Equal(new ReportTotal("UAH", "2.3", 22), Assert.Single(report.Totals));
        Assert.Collection(report.Categories,
            row => Assert.Equal(new ReportRow("UAH", salary.Id, "2.1", 21), row),
            row => Assert.Equal(new ReportRow("UAH", bonus.Id, "0.2", 1), row));
        var filtered = await browser.GetFromJsonAsync<ReportDto>($"/api/income-reports?{period}&categoryId={bonus.Id}") ?? throw new InvalidOperationException();
        Assert.Equal(new ReportTotal("UAH", "0.2", 1), Assert.Single(filtered.Totals));
        Assert.Equal(bonus.Id, Assert.Single(filtered.Categories).CategoryId);
        var foreign = await browser.GetFromJsonAsync<ReportDto>($"/api/income-reports?categoryId={privateCategory.Id}") ?? throw new InvalidOperationException();
        Assert.Empty(foreign.Totals);
        Assert.Empty(foreign.Categories);
        var outside = await browser.GetFromJsonAsync<ReportDto>($"/api/income-reports?from={monthEnd.AddDays(1):yyyy-MM-dd}") ?? throw new InvalidOperationException();
        Assert.Empty(outside.Totals);
        Assert.Empty(outside.Categories);
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await browser.GetAsync($"/api/income-reports?from={monthEnd:yyyy-MM-dd}&to={monthStart:yyyy-MM-dd}")).StatusCode);

        (await browser.PutAsJsonAsync($"/api/incomes/{first.Id}", new IncomeInput("0.15", bonus.Id, first.Description, first.Date, first.Version))).EnsureSuccessStatusCode();
        (await browser.PutAsJsonAsync("/api/profile", new PreferencesRequest(profile.Language, profile.Theme, profile.TimeZone, "USD", profile.AiConsent, profile.Version))).EnsureSuccessStatusCode();
        var updated = await browser.GetFromJsonAsync<ReportDto>($"/api/income-reports?{period}") ?? throw new InvalidOperationException();
        Assert.Equal(new ReportTotal("USD", "2.35", 22), Assert.Single(updated.Totals));
        Assert.Collection(updated.Categories,
            row => Assert.Equal(new ReportRow("USD", salary.Id, "2", 20), row),
            row => Assert.Equal(new ReportRow("USD", bonus.Id, "0.35", 2), row));
        var expenseReportAfter = await browser.GetFromJsonAsync<ReportDto>("/api/reports") ?? throw new InvalidOperationException();
        Assert.Equal(expenseReport.Totals.Select(total => total with { Currency = "USD" }), expenseReportAfter.Totals);
        Assert.Equal(expenseReport.Categories.Select(row => row with { Currency = "USD" }), expenseReportAfter.Categories);
    }

    [PostgresFact]
    public async Task IncomeIsExactScopedIdempotentAndSeparateFromExpenses()
    {
        await using var factory = await Factory();
        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var browser = await Browser(factory, telegramId);
        using var stranger = await Browser(factory, telegramId + 1);
        var expenseReport = await browser.GetStringAsync("/api/reports");
        var expenseCatalog = await browser.GetFromJsonAsync<CatalogDto>("/api/catalog") ?? throw new InvalidOperationException();
        var createCategory = new IncomeCategoryRequest(Guid.NewGuid(), "Salary", "tags", 0);
        var categoryResponse = await browser.PostAsJsonAsync("/api/income-categories", createCategory);
        categoryResponse.EnsureSuccessStatusCode();
        var category = await categoryResponse.Content.ReadFromJsonAsync<CatalogItemDto>() ?? throw new InvalidOperationException();
        Assert.Equal(category.Id, (await (await browser.PostAsJsonAsync("/api/income-categories", createCategory)).Content.ReadFromJsonAsync<CatalogItemDto>())?.Id);
        var foreignCategories = await stranger.GetFromJsonAsync<CatalogDto>("/api/income-categories") ?? throw new InvalidOperationException();
        Assert.DoesNotContain(foreignCategories.Categories, item => item.Id == category.Id);
        Assert.Equal(HttpStatusCode.Conflict, (await browser.PostAsJsonAsync("/api/income-categories", createCategory with { Name = "Changed" })).StatusCode);
        var profile = await browser.GetFromJsonAsync<ProfileDto>("/api/profile") ?? throw new InvalidOperationException();
        var date = Rules.MonthBounds(profile.Today).From;
        var input = new CreateIncomeRequest(Guid.NewGuid(), "0.10", category.Id, "Salary", date);
        var duplicates = await Task.WhenAll(browser.PostAsJsonAsync("/api/incomes", input), browser.PostAsJsonAsync("/api/incomes", input));
        foreach (var response in duplicates) response.EnsureSuccessStatusCode();
        var income = await duplicates[0].Content.ReadFromJsonAsync<IncomeDto>() ?? throw new InvalidOperationException();
        Assert.Equal("0.1", income.Amount);
        Assert.Equal(HttpStatusCode.Conflict, (await browser.PostAsJsonAsync("/api/incomes", input with { Amount = "2" })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await stranger.PostAsJsonAsync("/api/incomes", input with { RequestId = Guid.NewGuid() })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await browser.PostAsJsonAsync("/api/incomes", input with { RequestId = Guid.NewGuid(), CategoryId = expenseCatalog.Categories[0].Id })).StatusCode);
        foreach (var amount in new[] { "0", "-1", "0.001" })
            Assert.Equal(HttpStatusCode.UnprocessableEntity, (await browser.PostAsJsonAsync("/api/incomes", input with { RequestId = Guid.NewGuid(), Amount = amount })).StatusCode);
        (await browser.PostAsJsonAsync("/api/incomes", input with { RequestId = Guid.NewGuid(), Amount = "0.20" })).EnsureSuccessStatusCode();
        var categoryPath = $"/api/incomes?categoryId={category.Id}";
        var page = await browser.GetFromJsonAsync<IncomePage>(categoryPath) ?? throw new InvalidOperationException();
        Assert.Equal("0.3", page.Total);
        Assert.Equal(2, page.Items.Count);
        Assert.Empty((await stranger.GetFromJsonAsync<IncomePage>(categoryPath))!.Items);
        Assert.Empty((await browser.GetFromJsonAsync<IncomePage>($"{categoryPath}&from={date.AddDays(1):yyyy-MM-dd}"))!.Items);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.DeleteAsync($"/api/income-categories/{category.Id}?version={category.Version}")).StatusCode);
        var path = $"/api/incomes/{income.Id}";
        var edit = new IncomeInput("0.15", category.Id, "Updated", income.Date, income.Version);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PutAsJsonAsync(path, edit)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.DeleteAsync(path + $"?version={income.Version}")).StatusCode);
        var updated = await (await browser.PutAsJsonAsync(path, edit)).Content.ReadFromJsonAsync<IncomeDto>() ?? throw new InvalidOperationException();
        Assert.Equal(updated, await (await browser.PutAsJsonAsync(path, edit)).Content.ReadFromJsonAsync<IncomeDto>());
        Assert.Equal(HttpStatusCode.Conflict, (await browser.PutAsJsonAsync(path, edit with { Amount = "0.16" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await browser.DeleteAsync(path + $"?version={income.Version}")).StatusCode);
        (await browser.DeleteAsync(path + $"?version={updated.Version}")).EnsureSuccessStatusCode();
        (await browser.DeleteAsync(path + $"?version={updated.Version}")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await browser.PostAsJsonAsync("/api/incomes", input)).StatusCode);
        var remaining = Assert.Single((await browser.GetFromJsonAsync<IncomePage>(categoryPath))!.Items);
        var categoryUrl = $"/api/income-categories/{category.Id}?version={category.Version}";
        Assert.Equal(HttpStatusCode.NoContent, (await browser.DeleteAsync(categoryUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await browser.DeleteAsync(categoryUrl)).StatusCode);
        Assert.Empty((await browser.GetFromJsonAsync<IncomePage>(categoryPath))!.Items);
        Assert.Empty((await browser.GetFromJsonAsync<ReportDto>($"/api/income-reports?categoryId={category.Id}"))!.Categories);
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<Database>();
        Assert.True((await db.IncomeCategories.SingleAsync(x => x.Id == category.Id)).Deleted);
        Assert.True((await db.Incomes.SingleAsync(x => x.Id == income.Id)).Deleted);
        Assert.True((await db.Incomes.SingleAsync(x => x.Id == remaining.Id)).Deleted);
        Assert.Equal(HttpStatusCode.Conflict, (await browser.PostAsJsonAsync("/api/income-categories", createCategory)).StatusCode);
        Assert.Equal(expenseReport, await browser.GetStringAsync("/api/reports"));
        Assert.Equal(expenseCatalog.Categories.Count, (await browser.GetFromJsonAsync<CatalogDto>("/api/catalog"))?.Categories.Count);
    }
}
