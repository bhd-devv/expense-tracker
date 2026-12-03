using System.Net;
using System.Net.Http.Json;
using ExpenseTracker.Api.Features.Catalogs;
using ExpenseTracker.Api.Features.Expenses;
using ExpenseTracker.Api.Features.ExpenseSharing;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Features.Incomes;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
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
        Assert.Equal(2, partnerCatalog.Categories.Count);
        Assert.DoesNotContain(partnerCatalog.Categories, x => x.Name == unique.Name);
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
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await partner.DeleteAsync($"/api/categories/{shared.Id}?version={shared.Version}")).StatusCode);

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
    public async Task PartnershipIncomeCategoriesAreReadableAndSharedContributionsRemainOwned()
    {
        await using var factory = await Factory();
        var id = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var first = await Browser(factory, id);
        using var second = await Browser(factory, id + 1);
        var invite = await NewSharingInvite(first);
        var accepted = await second.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(invite.Code));
        accepted.EnsureSuccessStatusCode();
        var connection = (await accepted.Content.ReadFromJsonAsync<SharingStatus>())?.ConnectionId ?? throw new InvalidOperationException();
        var personalCatalog = await first.GetFromJsonAsync<CatalogDto>("/api/income-categories") ?? throw new InvalidOperationException();
        var partnerCategory = Assert.Single(personalCatalog.Categories, x => x.Scope == "partner");
        Assert.Single(personalCatalog.Categories, x => x.Scope == "mine");
        var partnerPage = await first.GetFromJsonAsync<IncomePage>($"/api/incomes?categoryId={partnerCategory.Id}&scope=partner")
            ?? throw new InvalidOperationException();
        Assert.True(Assert.Single(partnerPage.Items).IsPartner);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await first.PostAsJsonAsync("/api/incomes",
            new CreateIncomeRequest(Guid.NewGuid(), "10", partnerCategory.Id, "Forbidden", null))).StatusCode);

        var category = new IncomeCategoryRequest(Guid.NewGuid(), "Shared income", "tags", 0, connection);
        (await first.PostAsJsonAsync("/api/income-categories", category)).EnsureSuccessStatusCode();
        (await first.PostAsJsonAsync("/api/incomes", new CreateIncomeRequest(Guid.NewGuid(), "10", category.RequestId, "First", null))).EnsureSuccessStatusCode();
        (await second.PostAsJsonAsync("/api/incomes", new CreateIncomeRequest(Guid.NewGuid(), "15", category.RequestId, "Second", null))).EnsureSuccessStatusCode();
        var shared = await first.GetFromJsonAsync<IncomePage>($"/api/incomes?scope=both&categoryId={category.RequestId}")
            ?? throw new InvalidOperationException();
        Assert.Equal("25", shared.Total);
        Assert.Equal("First", Assert.Single(shared.Items, x => !x.IsPartner).Description);
        var other = Assert.Single(shared.Items, x => x.IsPartner);
        Assert.Equal("Second", other.Description);
        Assert.Equal(HttpStatusCode.NotFound, (await first.DeleteAsync($"/api/incomes/{other.Id}?version={other.Version}")).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await first.DeleteAsync($"/api/income-categories/{category.RequestId}?version=1")).StatusCode);

        (await second.DeleteAsync($"/api/expense-sharing/connection/{connection}")).EnsureSuccessStatusCode();
        var history = await second.GetFromJsonAsync<IncomePage>($"/api/incomes?scope=both&categoryId={category.RequestId}")
            ?? throw new InvalidOperationException();
        Assert.Equal(other.Id, Assert.Single(history.Items).Id);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await second.PostAsJsonAsync("/api/incomes",
            new CreateIncomeRequest(Guid.NewGuid(), "10", category.RequestId, "Former partnership", null))).StatusCode);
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
