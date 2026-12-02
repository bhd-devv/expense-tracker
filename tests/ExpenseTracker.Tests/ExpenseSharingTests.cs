using System.Net;
using System.Net.Http.Json;
using ExpenseTracker.Api.Features.Catalogs;
using ExpenseTracker.Api.Features.Expenses;
using ExpenseTracker.Api.Features.ExpenseSharing;
using ExpenseTracker.Api.Features.Users;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
    [PostgresFact]
    public async Task ExpenseSharingIsMutualReadOnlyAndRevocable()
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
        var own = await SharedTestExpense(issuer, "Issuer history");
        var other = await SharedTestExpense(partner, "Partner history");
        var outsider = await SharedTestExpense(stranger, "Private history");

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
        Assert.Contains(combined.Catalog.Categories, x => x.Id == other.CategoryId && x.IsPartner && x.Limit is null);
        Assert.Equal(own.Id, Assert.Single((await ReadExpenseView(partner, "?scope=partner")).Page.Items).Id);
        Assert.Equal(other.Id, Assert.Single((await ReadExpenseView(partner, "?scope=mine")).Page.Items).Id);
        Assert.Equal(other.Id, Assert.Single((await ReadExpenseView(issuer, $"?categoryId={other.CategoryId}")).Page.Items).Id);
        Assert.Equal(outsider.Id, Assert.Single((await ReadExpenseView(stranger)).Page.Items).Id);

        Assert.Equal(HttpStatusCode.NotFound, (await issuer.PutAsJsonAsync($"/api/expenses/{other.Id}",
            new ExpenseInput(other.Amount, other.Currency, other.CategoryId, other.Description, other.Date, other.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await issuer.DeleteAsync($"/api/expenses/{other.Id}?version={other.Version}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await issuer.PutAsJsonAsync($"/api/categories/{other.CategoryId}", new CatalogRequest("Rename", false, 1))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await issuer.GetAsync($"/api/expenses/{other.Id}")).StatusCode);
        Assert.Contains((await ReadExpenseView(issuer)).Page.Items, x => x.Id == other.Id);

        var future = await SharedTestExpense(partner, "Partner future");
        Assert.Contains((await ReadExpenseView(issuer)).Page.Items, x => x.Id == future.Id && x.IsPartner);
        (await stranger.DeleteAsync($"/api/expense-sharing/connection/{connection}")).EnsureSuccessStatusCode();
        Assert.Equal(connection, (await ReadExpenseView(issuer)).ConnectionId);
        (await partner.DeleteAsync($"/api/expense-sharing/connection/{connection}")).EnsureSuccessStatusCode();
        Assert.Equal(own.Id, Assert.Single((await ReadExpenseView(issuer, "?scope=partner")).Page.Items).Id);
        Assert.DoesNotContain((await ReadExpenseView(partner)).Catalog.Categories, x => x.IsPartner);
        Assert.Null((await ReadExpenseView(issuer)).ConnectionId);
        Assert.Null((await ReadExpenseView(partner)).ConnectionId);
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

    private static async Task<ExpenseDto> SharedTestExpense(HttpClient browser, string description)
    {
        var category = (await browser.GetFromJsonAsync<CatalogDto>("/api/catalog"))?.Categories[0] ?? throw new InvalidOperationException();
        using var response = await browser.PostAsJsonAsync("/api/drafts", new CreateDraftRequest(Guid.NewGuid(), "", "manual"));
        response.EnsureSuccessStatusCode();
        var draft = await response.Content.ReadFromJsonAsync<DraftDto>() ?? throw new InvalidOperationException();
        using var confirmation = await browser.PostAsJsonAsync($"/api/drafts/{draft.Id}/confirm",
            new ExpenseInput("12.50", draft.Currency, category.Id, description, draft.Date, draft.Version));
        confirmation.EnsureSuccessStatusCode();
        return await confirmation.Content.ReadFromJsonAsync<ExpenseDto>() ?? throw new InvalidOperationException();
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
