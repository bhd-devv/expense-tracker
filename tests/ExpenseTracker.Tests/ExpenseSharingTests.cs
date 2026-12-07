using System.Net;
using System.Net.Http.Json;
using ExpenseTracker.Api.Features.Catalogs;
using ExpenseTracker.Api.Features.Expenses;
using ExpenseTracker.Api.Features.ExpenseSharing;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Features.Incomes;
using ExpenseTracker.Api.Features.Reports;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
    [PostgresFact]
    public async Task SharedCategoryLimitCanBeManagedByEitherPartnerAndCountsBothContributions()
    {
        await using var factory = await Factory();
        var id = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var first = await Browser(factory, id);
        using var second = await Browser(factory, id + 1);
        using var stranger = await Browser(factory, id + 2);
        var invite = await NewSharingInvite(first);
        var accepted = await second.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(invite.Code));
        accepted.EnsureSuccessStatusCode();
        var connection = (await accepted.Content.ReadFromJsonAsync<SharingStatus>())?.ConnectionId ?? throw new InvalidOperationException();
        var personal = await CreateSharedTestCategory(first, "Personal budget", "tags");
        var shared = await CreateSharedTestCategory(first, "Joint budget", "tags", connection);
        var path = $"/api/categories/{shared.Id}/limit";
        var create = new CategoryLimitRequest("30", "UAH", shared.Version);

        Assert.Equal(HttpStatusCode.NotFound, (await second.PutAsJsonAsync($"/api/categories/{personal.Id}/limit", create)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PutAsJsonAsync(path, create)).StatusCode);
        var set = await second.PutAsJsonAsync(path, create);
        set.EnsureSuccessStatusCode();
        shared = await set.Content.ReadFromJsonAsync<CatalogItemDto>() ?? throw new InvalidOperationException();
        Assert.Equal("shared", shared.Scope);
        Assert.Equal("30", shared.Limit?.Amount);
        Assert.Equal(HttpStatusCode.Conflict, (await first.PutAsJsonAsync(path, create)).StatusCode);

        await SharedTestExpense(first, "First partner", shared.Id);
        await SharedTestExpense(second, "Second partner", shared.Id);
        foreach (var browser in new[] { first, second })
        {
            var view = await ReadExpenseView(browser);
            var limit = Assert.Single(view.Catalog.Categories, x => x.Id == shared.Id).Limit ?? throw new InvalidOperationException();
            Assert.Equal("25", limit.Spent);
            Assert.Equal(83.3m, limit.UsedPercent);
            Assert.False(limit.Exceeded);
        }

        var changed = await first.PutAsJsonAsync(path, new CategoryLimitRequest("20", "UAH", shared.Version));
        changed.EnsureSuccessStatusCode();
        shared = await changed.Content.ReadFromJsonAsync<CatalogItemDto>() ?? throw new InvalidOperationException();
        Assert.Equal("25", shared.Limit?.Spent);
        Assert.True(shared.Limit?.Exceeded);
        var removed = await second.PutAsJsonAsync(path, new CategoryLimitRequest(null, null, shared.Version));
        removed.EnsureSuccessStatusCode();
        shared = await removed.Content.ReadFromJsonAsync<CatalogItemDto>() ?? throw new InvalidOperationException();
        Assert.Null(shared.Limit);
        Assert.Null(Assert.Single((await ReadExpenseView(first)).Catalog.Categories, x => x.Id == shared.Id).Limit);

        (await first.DeleteAsync($"/api/expense-sharing/connection/{connection}")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await second.PutAsJsonAsync(path,
            new CategoryLimitRequest("50", "UAH", shared.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await first.PutAsJsonAsync(path,
            new CategoryLimitRequest("50", "UAH", shared.Version))).StatusCode);
    }

    [PostgresFact]
    public async Task PartnerCategoryLimitsAndFilteredExpensesAreReadOnlyAndRequireActivePartnership()
    {
        await using var factory = await Factory();
        var id = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var viewer = await Browser(factory, id);
        using var partner = await Browser(factory, id + 1);
        using var stranger = await Browser(factory, id + 2);
        var profile = await partner.GetFromJsonAsync<ProfileDto>("/api/profile") ?? throw new InvalidOperationException();
        (await partner.PutAsJsonAsync("/api/profile", new PreferencesRequest(profile.Language, profile.Theme, profile.TimeZone,
            "EUR", profile.AiConsent, profile.Version))).EnsureSuccessStatusCode();
        var ownCategory = await CreateSharedTestCategory(viewer, "Personal budget", "tags");
        var category = await CreateSharedTestCategory(partner, "Personal budget", "tags");
        var emptyCategory = await CreateSharedTestCategory(partner, "Empty budget", "tags");
        var limitPath = $"/api/categories/{category.Id}/limit";
        var savedLimit = await partner.PutAsJsonAsync(limitPath, new CategoryLimitRequest("10", "EUR", category.Version));
        savedLimit.EnsureSuccessStatusCode();
        category = await savedLimit.Content.ReadFromJsonAsync<CatalogItemDto>() ?? throw new InvalidOperationException();
        (await partner.PutAsJsonAsync($"/api/categories/{emptyCategory.Id}/limit",
            new CategoryLimitRequest("30", "EUR", emptyCategory.Version))).EnsureSuccessStatusCode();
        await SharedTestExpense(viewer, "Own expense", ownCategory.Id);
        var expense = await SharedTestExpense(partner, "Partner expense", category.Id);
        var deleted = await SharedTestExpense(partner, "Deleted expense", category.Id);
        (await partner.DeleteAsync($"/api/expenses/{deleted.Id}?version={deleted.Version}")).EnsureSuccessStatusCode();
        var connection = await ConnectSavingsPartners(viewer, partner);
        var shared = await CreateSharedTestCategory(viewer, "Shared expenses", "tags", connection);
        await SharedTestExpense(partner, "Another category", shared.Id);

        foreach (var scope in new[] { "mine", "partner", "both" })
        {
            var view = await ReadExpenseView(viewer, $"?scope={scope}&categoryId={category.Id}");
            var item = Assert.Single(view.Catalog.Categories, x => x.Id == category.Id);
            Assert.Equal("partner", item.Scope);
            var limit = item.Limit ?? throw new InvalidOperationException();
            Assert.Equal("10", limit.Amount);
            Assert.Equal("EUR", limit.Currency);
            Assert.Equal("12.5", limit.Spent);
            Assert.Equal(125m, limit.UsedPercent);
            Assert.True(limit.Exceeded);
            Assert.Equal(Rules.MonthBounds(profile.Today), (limit.From, limit.To));
            if (scope == "mine") Assert.Empty(view.Page.Items);
            else
            {
                var row = Assert.Single(view.Page.Items);
                Assert.Equal(expense.Id, row.Id);
                Assert.True(row.IsPartner);
                Assert.Equal("EUR", row.Currency);
                Assert.Equal(new ReportTotal("EUR", "12.5", 1), Assert.Single(view.Report.Totals));
                Assert.Equal(category.Id, Assert.Single(view.Report.Categories).CategoryId);
            }
        }
        var catalog = await viewer.GetFromJsonAsync<CatalogDto>("/api/catalog") ?? throw new InvalidOperationException();
        Assert.Equal("12.5", Assert.Single(catalog.Categories, x => x.Id == category.Id).Limit?.Spent);
        Assert.Equal("0", Assert.Single(catalog.Categories, x => x.Id == emptyCategory.Id).Limit?.Spent);
        Assert.Null(Assert.Single(catalog.Categories, x => x.Id == ownCategory.Id).Limit);
        Assert.Equal(HttpStatusCode.NotFound, (await viewer.PutAsJsonAsync(limitPath,
            new CategoryLimitRequest("50", "EUR", category.Version))).StatusCode);
        await CannotConfirmExpense(viewer, category.Id);
        var outsider = await ReadExpenseView(stranger, $"?scope=partner&categoryId={category.Id}");
        Assert.DoesNotContain(outsider.Catalog.Categories, x => x.Id == category.Id);
        Assert.Empty(outsider.Page.Items);

        (await viewer.DeleteAsync($"/api/expense-sharing/connection/{connection}")).EnsureSuccessStatusCode();
        var disconnected = await ReadExpenseView(viewer, $"?scope=partner&categoryId={category.Id}");
        Assert.DoesNotContain(disconnected.Catalog.Categories, x => x.Id == category.Id);
        Assert.Empty(disconnected.Page.Items);
        Assert.Empty(disconnected.Report.Totals);
        Assert.Equal("12.5", Assert.Single((await ReadExpenseView(partner)).Catalog.Categories, x => x.Id == category.Id).Limit?.Spent);
    }

    [PostgresFact]
    public async Task PartnershipKeepsPersonalCategoriesSeparateAndAttributesSharedExpenses()
    {
        await using var factory = await Factory();
        var id = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var issuer = await Browser(factory, id);
        using var partner = await Browser(factory, id + 1);
        using var stranger = await Browser(factory, id + 2);
        using var anonymous = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/expense-view")).StatusCode);

        var profile = await partner.GetFromJsonAsync<ProfileDto>("/api/profile") ?? throw new InvalidOperationException();
        (await partner.PutAsJsonAsync("/api/profile", new PreferencesRequest(profile.Language, profile.Theme, profile.TimeZone,
            "EUR", profile.AiConsent, profile.Version))).EnsureSuccessStatusCode();
        var own = Assert.Single((await ReadExpenseView(issuer)).Page.Items);
        var other = Assert.Single((await ReadExpenseView(partner)).Page.Items);
        var unique = await CreateSharedTestCategory(issuer, "Weekend trips", "tags");
        var partnerOnly = await CreateSharedTestCategory(partner, "Family outings", "tags");
        var outsider = Assert.Single((await ReadExpenseView(stranger)).Page.Items);

        var invite = await NewSharingInvite(issuer);
        Assert.Equal(HttpStatusCode.NotFound, (await issuer.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(invite.Code))).StatusCode);
        Assert.Equal(own.Id, Assert.Single((await ReadExpenseView(issuer)).Page.Items).Id);

        var accepted = await partner.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(invite.Code.ToLowerInvariant()));
        accepted.EnsureSuccessStatusCode();
        var connection = (await accepted.Content.ReadFromJsonAsync<SharingStatus>())?.ConnectionId ?? throw new InvalidOperationException();
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(invite.Code))).StatusCode);

        var combined = await ReadExpenseView(issuer);
        Assert.Equal(connection, combined.ConnectionId);
        Assert.Equal(2, combined.Page.Items.Count);
        Assert.Equal(own.Id, Assert.Single(combined.Page.Items, x => !x.IsPartner).Id);
        Assert.Equal(other.Id, Assert.Single(combined.Page.Items, x => x.IsPartner).Id);
        Assert.Equal(new[] { "UAH", "EUR" }, combined.Report.Totals.Select(x => x.Currency));
        Assert.Equal(4, combined.Catalog.Categories.Count);
        Assert.Equal("partner", Assert.Single(combined.Catalog.Categories, x => x.Id == other.CategoryId).Scope);
        Assert.Equal(other.CategoryId, Assert.Single(combined.Page.Items, x => x.IsPartner).CategoryId);
        Assert.Equal("mine", Assert.Single(combined.Catalog.Categories, x => x.Id == unique.Id).Scope);
        Assert.Equal("partner", Assert.Single(combined.Catalog.Categories, x => x.Id == partnerOnly.Id).Scope);
        var partnerCatalog = await partner.GetFromJsonAsync<CatalogDto>("/api/catalog") ?? throw new InvalidOperationException();
        Assert.Equal(4, partnerCatalog.Categories.Count);
        Assert.Equal("partner", Assert.Single(partnerCatalog.Categories, x => x.Id == unique.Id).Scope);
        Assert.Equal(own.Id, Assert.Single((await ReadExpenseView(partner, "?scope=partner")).Page.Items).Id);
        Assert.Equal(other.Id, Assert.Single((await ReadExpenseView(partner, "?scope=mine")).Page.Items).Id);
        Assert.Equal(own.Id, Assert.Single((await ReadExpenseView(issuer, $"?categoryId={own.CategoryId}")).Page.Items).Id);
        Assert.Equal(other.Id, Assert.Single((await ReadExpenseView(issuer, $"?categoryId={other.CategoryId}")).Page.Items).Id);
        Assert.Empty((await ReadExpenseView(issuer, $"?scope=partner&categoryId={own.CategoryId}")).Page.Items);
        Assert.Equal(outsider.Id, Assert.Single((await ReadExpenseView(stranger)).Page.Items).Id);

        Assert.Equal(HttpStatusCode.NotFound, (await issuer.PutAsJsonAsync($"/api/expenses/{other.Id}",
            new ExpenseInput(other.Amount, other.Currency, other.CategoryId, other.Description, other.Date, other.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await issuer.DeleteAsync($"/api/expenses/{other.Id}?version={other.Version}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await issuer.PutAsJsonAsync($"/api/categories/{other.CategoryId}", new CatalogRequest("Rename", false, 1))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await issuer.GetAsync($"/api/expenses/{other.Id}")).StatusCode);
        Assert.Contains((await ReadExpenseView(issuer)).Page.Items, x => x.Id == other.Id);

        var createdWhileConnected = await CreateSharedTestCategory(partner, "New category", "tags");
        Assert.Single((await ReadExpenseView(issuer)).Catalog.Categories, x => x.Name == createdWhileConnected.Name && x.Id == createdWhileConnected.Id);
        await CannotConfirmExpense(issuer, createdWhileConnected.Id);
        var shared = await CreateSharedTestCategory(partner, "Utilities", "tags", connection);
        Assert.Equal("shared", shared.Scope);
        await CannotConfirmExpense(stranger, shared.Id);
        var firstShared = await SharedTestExpense(issuer, "First contribution", shared.Id);
        var secondShared = await SharedTestExpense(partner, "Second contribution", shared.Id);
        var sharedView = await ReadExpenseView(issuer, $"?categoryId={shared.Id}");
        Assert.Equal(firstShared.Id, Assert.Single(sharedView.Page.Items, x => !x.IsPartner).Id);
        Assert.Equal(secondShared.Id, Assert.Single(sharedView.Page.Items, x => x.IsPartner).Id);
        Assert.All(sharedView.Report.Categories, row => Assert.Equal(shared.Id, row.CategoryId));
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PutAsJsonAsync($"/api/categories/{shared.Id}",
            new CatalogRequest("Outsider", false, shared.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.DeleteAsync($"/api/categories/{shared.Id}?version={shared.Version}")).StatusCode);
        var renamed = await issuer.PutAsJsonAsync($"/api/categories/{shared.Id}",
            new CatalogRequest("Household", false, shared.Version, shared.Icon));
        renamed.EnsureSuccessStatusCode();
        shared = await renamed.Content.ReadFromJsonAsync<CatalogItemDto>() ?? throw new InvalidOperationException();
        Assert.Equal("Household", Assert.Single((await ReadExpenseView(partner)).Catalog.Categories, x => x.Id == shared.Id).Name);
        var limited = await issuer.PutAsJsonAsync($"/api/categories/{shared.Id}/limit",
            new CategoryLimitRequest("50", "UAH", shared.Version));
        limited.EnsureSuccessStatusCode();
        shared = await limited.Content.ReadFromJsonAsync<CatalogItemDto>() ?? throw new InvalidOperationException();

        var archivePath = $"/api/categories/{shared.Id}?version={shared.Version}";
        (await partner.DeleteAsync(archivePath)).EnsureSuccessStatusCode();
        (await partner.DeleteAsync(archivePath)).EnsureSuccessStatusCode();
        var archived = Assert.Single((await ReadExpenseView(issuer)).Catalog.Categories, x => x.Id == shared.Id);
        Assert.True(archived.Archived);
        Assert.Equal(shared.Version + 1, archived.Version);
        Assert.Equal("50", archived.Limit?.Amount);
        Assert.Equal("25", archived.Limit?.Spent);
        foreach (var browser in new[] { issuer, partner })
        {
            var history = await ReadExpenseView(browser, $"?categoryId={shared.Id}");
            Assert.True(Assert.Single(history.Catalog.Categories, x => x.Id == shared.Id).Archived);
            Assert.Equal(2, history.Page.Items.Count);
            await CannotConfirmExpense(browser, shared.Id);
        }
        var restored = await issuer.PutAsJsonAsync($"/api/categories/{shared.Id}",
            new CatalogRequest(archived.Name, false, archived.Version, archived.Icon));
        restored.EnsureSuccessStatusCode();
        shared = await restored.Content.ReadFromJsonAsync<CatalogItemDto>() ?? throw new InvalidOperationException();
        Assert.False(shared.Archived);
        Assert.Equal("50", shared.Limit?.Amount);
        Assert.False(Assert.Single((await ReadExpenseView(partner)).Catalog.Categories, x => x.Id == shared.Id).Archived);
        var afterRestore = await SharedTestExpense(partner, "After restore", shared.Id);
        Assert.Contains((await ReadExpenseView(issuer, $"?categoryId={shared.Id}")).Page.Items,
            x => x.Id == afterRestore.Id);

        (await stranger.DeleteAsync($"/api/expense-sharing/connection/{connection}")).EnsureSuccessStatusCode();
        Assert.Equal(connection, (await ReadExpenseView(issuer)).ConnectionId);
        (await partner.DeleteAsync($"/api/expense-sharing/connection/{connection}")).EnsureSuccessStatusCode();
        var former = await ReadExpenseView(issuer, $"?categoryId={shared.Id}");
        Assert.Null(former.ConnectionId);
        Assert.Equal(firstShared.Id, Assert.Single(former.Page.Items).Id);
        Assert.Equal("history", Assert.Single(former.Catalog.Categories, x => x.Id == shared.Id).Scope);
        await CannotConfirmExpense(issuer, shared.Id);
        Assert.Null((await ReadExpenseView(partner)).ConnectionId);
        var newInvite = await NewSharingInvite(stranger);
        (await issuer.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(newInvite.Code))).EnsureSuccessStatusCode();
        Assert.Empty((await ReadExpenseView(stranger, $"?categoryId={shared.Id}")).Page.Items);
    }

    [PostgresFact]
    public async Task PartnershipIncomeAndCategoriesAreSeparatedByOwner()
    {
        await using var factory = await Factory();
        var id = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var first = await Browser(factory, id);
        using var second = await Browser(factory, id + 1);
        var invite = await NewSharingInvite(first);
        var accepted = await second.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(invite.Code));
        accepted.EnsureSuccessStatusCode();
        var connection = (await accepted.Content.ReadFromJsonAsync<SharingStatus>())?.ConnectionId ?? throw new InvalidOperationException();
        var profile = await second.GetFromJsonAsync<ProfileDto>("/api/profile") ?? throw new InvalidOperationException();
        (await second.PutAsJsonAsync("/api/profile", new PreferencesRequest(profile.Language, profile.Theme, profile.TimeZone,
            "EUR", profile.AiConsent, profile.Version))).EnsureSuccessStatusCode();
        var personalCatalog = await first.GetFromJsonAsync<CatalogDto>("/api/income-categories") ?? throw new InvalidOperationException();
        var partnerCategory = Assert.Single(personalCatalog.Categories, x => x.Scope == "partner");
        var ownCategory = Assert.Single(personalCatalog.Categories, x => x.Scope == "mine");
        Assert.Equal(2, personalCatalog.Categories.Count);
        var partnerPage = await first.GetFromJsonAsync<IncomePage>("/api/incomes?scope=partner")
            ?? throw new InvalidOperationException();
        var partnerIncome = Assert.Single(partnerPage.Items);
        Assert.True(partnerIncome.IsPartner);
        Assert.Equal(partnerCategory.Id, partnerIncome.CategoryId);
        Assert.Equal("EUR", partnerPage.Currency);
        var ownPage = await first.GetFromJsonAsync<IncomePage>("/api/incomes?scope=mine") ?? throw new InvalidOperationException();
        Assert.Equal(ownCategory.Id, Assert.Single(ownPage.Items).CategoryId);
        Assert.Equal("UAH", ownPage.Currency);
        Assert.False(Assert.Single(ownPage.Items).IsPartner);
        var report = await first.GetFromJsonAsync<ReportDto>($"/api/income-reports?scope=partner&categoryId={partnerCategory.Id}")
            ?? throw new InvalidOperationException();
        Assert.Equal(new ReportTotal("EUR", partnerPage.Total, 1), Assert.Single(report.Totals));
        Assert.Equal(partnerCategory.Id, Assert.Single(report.Categories).CategoryId);
        var ownReport = await first.GetFromJsonAsync<ReportDto>($"/api/income-reports?categoryId={partnerCategory.Id}")
            ?? throw new InvalidOperationException();
        Assert.Empty(ownReport.Categories);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await first.GetAsync("/api/incomes?scope=both")).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await first.GetAsync("/api/income-reports?scope=both")).StatusCode);

        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await first.PostAsJsonAsync("/api/incomes",
            new CreateIncomeRequest(Guid.NewGuid(), "10", partnerCategory.Id, "Forbidden", null))).StatusCode);
        var sharedCategory = new IncomeCategoryRequest(Guid.NewGuid(), "Shared income", "tags", 0, connection);
        Assert.Equal(HttpStatusCode.Conflict, (await first.PostAsJsonAsync("/api/income-categories", sharedCategory)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await first.PutAsJsonAsync($"/api/income-categories/{partnerCategory.Id}",
            new IncomeCategoryRequest(partnerCategory.Id, "Changed", "tags", partnerCategory.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await first.DeleteAsync($"/api/income-categories/{partnerCategory.Id}?version={partnerCategory.Version}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await first.DeleteAsync($"/api/incomes/{partnerIncome.Id}?version={partnerIncome.Version}")).StatusCode);

        (await second.DeleteAsync($"/api/expense-sharing/connection/{connection}")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await first.GetAsync("/api/incomes?scope=partner")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await first.GetAsync("/api/income-reports?scope=partner")).StatusCode);
        var catalogAfterDisconnect = await first.GetFromJsonAsync<CatalogDto>("/api/income-categories") ?? throw new InvalidOperationException();
        Assert.Equal(ownCategory.Id, Assert.Single(catalogAfterDisconnect.Categories).Id);
        var history = await second.GetFromJsonAsync<IncomePage>("/api/incomes")
            ?? throw new InvalidOperationException();
        Assert.Equal(partnerIncome.Id, Assert.Single(history.Items).Id);
    }

    [PostgresFact]
    public async Task ExpenseSharingInvitationsExpireAndOnlyOneConcurrentAcceptanceSucceeds()
    {
        var clock = new Clock { Now = DateTimeOffset.UtcNow };
        await using var factory = await Factory(services => services.AddSingleton<TimeProvider>(clock));
        var id = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var issuer = await Browser(factory, id, clock.Now);
        using var first = await Browser(factory, id + 1, clock.Now);
        var canceled = await NewSharingInvite(issuer);
        (await issuer.DeleteAsync($"/api/expense-sharing/invite/{canceled.Id}")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await first.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(canceled.Code))).StatusCode);

        var expired = await NewSharingInvite(issuer);
        clock.Now = expired.ExpiresAt.AddSeconds(1);
        using var issuerToday = await Browser(factory, id, clock.Now);
        using var firstToday = await Browser(factory, id + 1, clock.Now);
        using var secondToday = await Browser(factory, id + 2, clock.Now);
        Assert.Equal(HttpStatusCode.NotFound, (await firstToday.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(expired.Code))).StatusCode);
        var valid = await NewSharingInvite(issuerToday);
        (await issuerToday.DeleteAsync($"/api/expense-sharing/invite/{expired.Id}")).EnsureSuccessStatusCode();
        var results = await Task.WhenAll(
            firstToday.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(valid.Code)),
            secondToday.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(valid.Code)));
        Assert.Single(results, x => x.StatusCode == HttpStatusCode.OK);
        Assert.Single(results, x => x.StatusCode == HttpStatusCode.NotFound);
        Assert.NotNull((await ReadExpenseView(issuerToday)).ConnectionId);
    }

    private static async Task<CatalogItemDto> CreateSharedTestCategory(HttpClient browser, string name, string icon, Guid? connection = null)
    {
        using var response = await browser.PostAsJsonAsync("/api/categories", new CatalogRequest(name, false, 0, icon, connection));
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<CatalogItemDto>() ?? throw new InvalidOperationException();
    }

    private static async Task<ExpenseDto> SharedTestExpense(HttpClient browser, string description, Guid? categoryId = null)
    {
        var category = categoryId ?? (await browser.GetFromJsonAsync<CatalogDto>("/api/catalog"))?.Categories[0].Id ?? throw new InvalidOperationException();
        using var response = await browser.PostAsJsonAsync("/api/drafts", new CreateDraftRequest(Guid.NewGuid(), "", "manual"));
        response.EnsureSuccessStatusCode();
        var draft = await response.Content.ReadFromJsonAsync<DraftDto>() ?? throw new InvalidOperationException();
        using var confirmation = await browser.PostAsJsonAsync($"/api/drafts/{draft.Id}/confirm",
            new ExpenseInput("12.50", draft.Currency, category, description, draft.Date, draft.Version));
        confirmation.EnsureSuccessStatusCode();
        return await confirmation.Content.ReadFromJsonAsync<ExpenseDto>() ?? throw new InvalidOperationException();
    }

    private static async Task CannotConfirmExpense(HttpClient browser, Guid categoryId)
    {
        using var response = await browser.PostAsJsonAsync("/api/drafts", new CreateDraftRequest(Guid.NewGuid(), "", "manual"));
        response.EnsureSuccessStatusCode();
        var draft = await response.Content.ReadFromJsonAsync<DraftDto>() ?? throw new InvalidOperationException();
        using var confirmation = await browser.PostAsJsonAsync($"/api/drafts/{draft.Id}/confirm",
            new ExpenseInput("12.50", draft.Currency, categoryId, "Forbidden", draft.Date, draft.Version));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, confirmation.StatusCode);
    }

    private static async Task<SharingInvitation> NewSharingInvite(HttpClient browser)
    {
        using var response = await browser.PostAsync("/api/expense-sharing/invite", null);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<SharingInvitation>() ?? throw new InvalidOperationException();
    }

    private static async Task<ExpenseView> ReadExpenseView(HttpClient browser, string query = "") =>
        await browser.GetFromJsonAsync<ExpenseView>("/api/expense-view" + query) ?? throw new InvalidOperationException();
}
