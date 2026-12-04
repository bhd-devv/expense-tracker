using System.Net;
using System.Net.Http.Json;
using ExpenseTracker.Api.Features.ExpenseSharing;
using ExpenseTracker.Api.Features.Savings;
using ExpenseTracker.Api.Features.Users;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
    private static async Task<Guid> ConnectSavingsPartners(HttpClient first, HttpClient partner)
    {
        var invite = await NewSharingInvite(first);
        var response = await partner.PostAsJsonAsync("/api/expense-sharing/accept", new AcceptSharingInvitation(invite.Code));
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<SharingStatus>())?.ConnectionId ?? throw new InvalidOperationException();
    }

    [PostgresFact]
    public async Task PersonalSavingsBecomeSharedWithTheirJournalWhenPartnersConnect()
    {
        await using var factory = await Factory();
        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var first = await Browser(factory, telegramId);
        using var second = await Browser(factory, telegramId + 1);
        const string accountsPath = "/api/savings";
        var create = new CreateSavingsRequest(Guid.NewGuid(), "Personal trip", "UAH");
        var accountPath = $"{accountsPath}/{create.RequestId}";
        var journalPath = $"{accountPath}/entries";
        var other = create with { RequestId = Guid.NewGuid(), Name = "Personal rainy day" };
        (await first.PostAsJsonAsync(accountsPath, create)).EnsureSuccessStatusCode();
        (await second.PostAsJsonAsync(accountsPath, other)).EnsureSuccessStatusCode();
        var entry = new SavingsEntryRequest(Guid.NewGuid(), "deposit", "12.5", new(2026, 12, 4), "Personal deposit");
        (await first.PostAsJsonAsync(journalPath, entry)).EnsureSuccessStatusCode();
        (await first.PostAsJsonAsync(journalPath, entry with { RequestId = Guid.NewGuid(), Kind = "withdrawal", Amount = "2.5" }))
            .EnsureSuccessStatusCode();
        var personal = (await first.GetFromJsonAsync<SavingsAccountsDto>(accountsPath))!;
        Assert.Null(personal.ConnectionId);
        var account = Assert.Single(personal.Items);
        Assert.Equal("10", account.Balance);
        Assert.Equal(other.RequestId, Assert.Single((await second.GetFromJsonAsync<SavingsAccountsDto>(accountsPath))!.Items).Id);
        Assert.Equal(HttpStatusCode.NotFound, (await second.GetAsync(journalPath)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await second.PostAsJsonAsync(journalPath, entry)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await second.DeleteAsync($"{accountPath}?version={account.Version}")).StatusCode);
        var owner = (await first.GetFromJsonAsync<ProfileDto>("/api/profile"))!;
        (await first.PutAsJsonAsync("/api/profile", new PreferencesRequest(owner.Language, owner.Theme, owner.TimeZone,
            "EUR", owner.AiConsent, owner.Version))).EnsureSuccessStatusCode();

        var connection = await ConnectSavingsPartners(first, second);
        var firstList = (await first.GetFromJsonAsync<SavingsAccountsDto>(accountsPath))!;
        var secondList = (await second.GetFromJsonAsync<SavingsAccountsDto>(accountsPath))!;
        Assert.Equal(connection, firstList.ConnectionId);
        Assert.Equal(connection, secondList.ConnectionId);
        Assert.Equal(firstList.Items, secondList.Items);
        Assert.Equal(2, firstList.Items.Count);
        var shared = (await second.GetFromJsonAsync<SavingsEntryPage>(journalPath))!;
        Assert.Equal(account.Id, shared.Account.Id);
        Assert.Equal(account.Balance, shared.Account.Balance);
        Assert.Equal("EUR", shared.Account.Currency);
        Assert.Contains(shared.Items, item => item.Id == entry.RequestId);
        Assert.Equal(HttpStatusCode.Conflict, (await first.DeleteAsync($"{accountPath}?version={account.Version}")).StatusCode);
        var retry = await first.PostAsJsonAsync(accountsPath, create);
        retry.EnsureSuccessStatusCode();
        Assert.Equal(shared.Account, await retry.Content.ReadFromJsonAsync<SavingsAccountDto>());
        (await second.PostAsJsonAsync(journalPath, entry with { RequestId = Guid.NewGuid(), Kind = "withdrawal", Amount = "3" }))
            .EnsureSuccessStatusCode();
        Assert.Equal("7", (await first.GetFromJsonAsync<SavingsEntryPage>(journalPath))!.Account.Balance);

        (await second.DeleteAsync($"/api/expense-sharing/connection/{connection}")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await first.GetAsync(journalPath)).StatusCode);
        var afterDisconnect = create with { RequestId = Guid.NewGuid(), Name = "New personal account" };
        (await first.PostAsJsonAsync(accountsPath, afterDisconnect)).EnsureSuccessStatusCode();
        var current = (await first.GetFromJsonAsync<SavingsAccountsDto>(accountsPath))!;
        Assert.Null(current.ConnectionId);
        Assert.Equal(afterDisconnect.RequestId, Assert.Single(current.Items).Id);
        (await first.DeleteAsync($"{accountsPath}/{afterDisconnect.RequestId}?version=1")).EnsureSuccessStatusCode();
        Assert.Empty((await first.GetFromJsonAsync<SavingsAccountsDto>(accountsPath))!.Items);
    }

    [PostgresFact]
    public async Task SavingsDeletionProtectsOwnershipVersionsAndRetryWithoutRestoringTheJournal()
    {
        await using var factory = await Factory();
        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var browser = await Browser(factory, telegramId);
        using var stranger = await Browser(factory, telegramId + 1);
        using var partner = await Browser(factory, telegramId + 2);
        var connection = await ConnectSavingsPartners(browser, partner);
        var reportBefore = await browser.GetStringAsync("/api/reports");
        var create = new CreateSavingsRequest(Guid.NewGuid(), "Delete with history", "UAH", connection);
        var response = await browser.PostAsJsonAsync("/api/savings", create);
        response.EnsureSuccessStatusCode();
        var account = await response.Content.ReadFromJsonAsync<SavingsAccountDto>() ?? throw new InvalidOperationException();
        Assert.Equal(1, account.Version);
        var path = $"/api/savings/{account.Id}";
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.DeleteAsync(path + "?version=1")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await browser.DeleteAsync(path)).StatusCode);
        var entry = new SavingsEntryRequest(Guid.NewGuid(), "deposit", "12.50", new(2026, 11, 5), "Synthetic deposit");
        (await browser.PostAsJsonAsync(path + "/entries", entry)).EnsureSuccessStatusCode();
        account = (await browser.GetFromJsonAsync<SavingsEntryPage>(path + "/entries"))?.Account ?? throw new InvalidOperationException();
        Assert.Equal(2, account.Version);
        Assert.Equal(HttpStatusCode.Conflict, (await browser.DeleteAsync(path + "?version=1")).StatusCode);
        var deletePath = path + $"?version={account.Version}";
        var duplicates = await Task.WhenAll(browser.DeleteAsync(deletePath), partner.DeleteAsync(deletePath));
        Assert.All(duplicates, result => Assert.Equal(HttpStatusCode.NoContent, result.StatusCode));
        Assert.Empty((await browser.GetFromJsonAsync<SavingsAccountsDto>("/api/savings"))?.Items ?? throw new InvalidOperationException());
        Assert.Equal(HttpStatusCode.NotFound, (await browser.GetAsync(path + "/entries")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await browser.PostAsJsonAsync(path + "/entries", entry)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await browser.PostAsJsonAsync("/api/savings", create)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await browser.DeleteAsync(path + "?version=999")).StatusCode);
        Assert.Equal(reportBefore, await browser.GetStringAsync("/api/reports"));

        // Empty accounts can also be deleted. A later account has its own fresh request ID.
        var empty = await (await browser.PostAsJsonAsync("/api/savings", create with { RequestId = Guid.NewGuid(), Name = "Empty" }))
            .Content.ReadFromJsonAsync<SavingsAccountDto>() ?? throw new InvalidOperationException();
        (await browser.DeleteAsync($"/api/savings/{empty.Id}?version={empty.Version}")).EnsureSuccessStatusCode();
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<Database>();
        Assert.True((await db.SavingsAccounts.SingleAsync(x => x.Id == account.Id)).Deleted);
        Assert.Equal(1, await db.SavingsEntries.CountAsync(x => x.AccountId == account.Id));
    }

    [PostgresFact]
    public async Task ConcurrentSavingsEntryAndDeletionCannotSilentlyDeleteAnUnseenChange()
    {
        await using var factory = await Factory();
        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var browser = await Browser(factory, telegramId);
        using var partner = await Browser(factory, telegramId + 1);
        var connection = await ConnectSavingsPartners(browser, partner);
        var account = await (await browser.PostAsJsonAsync("/api/savings", new CreateSavingsRequest(Guid.NewGuid(), "Concurrent", "UAH", connection)))
            .Content.ReadFromJsonAsync<SavingsAccountDto>() ?? throw new InvalidOperationException();
        var path = $"/api/savings/{account.Id}";
        var add = browser.PostAsJsonAsync(path + "/entries", new SavingsEntryRequest(Guid.NewGuid(), "deposit", "1", new(2026, 11, 5), "Synthetic"));
        var delete = partner.DeleteAsync(path + $"?version={account.Version}");
        await Task.WhenAll(add, delete);
        if (delete.Result.StatusCode == HttpStatusCode.NoContent)
            Assert.Equal(HttpStatusCode.NotFound, add.Result.StatusCode);
        else
        {
            Assert.Equal(HttpStatusCode.Conflict, delete.Result.StatusCode);
            Assert.Equal(HttpStatusCode.OK, add.Result.StatusCode);
            var current = (await browser.GetFromJsonAsync<SavingsEntryPage>(path + "/entries"))?.Account ?? throw new InvalidOperationException();
            Assert.Equal("1", current.Balance);
            (await browser.DeleteAsync(path + $"?version={current.Version}")).EnsureSuccessStatusCode();
        }
    }
}
