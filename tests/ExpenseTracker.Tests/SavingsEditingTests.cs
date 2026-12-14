using System.Net;
using System.Net.Http.Json;
using ExpenseTracker.Api.Features.Savings;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
    [PostgresFact]
    public async Task SavingsSettingsFollowOwnershipAndPreserveCreationRetriesAndLedger()
    {
        await using var factory = await Factory();
        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var owner = await Browser(factory, telegramId);
        using var partner = await Browser(factory, telegramId + 1);
        using var stranger = await Browser(factory, telegramId + 2);
        var create = new CreateSavingsRequest(Guid.NewGuid(), "Vacation", "UAH");
        var created = await owner.PostAsJsonAsync("/api/savings", create);
        created.EnsureSuccessStatusCode();
        var account = (await created.Content.ReadFromJsonAsync<SavingsAccountDto>())!;
        Assert.Null(account.Icon);
        Assert.Null(account.BalanceLimit);

        var path = $"/api/savings/{account.Id}";
        var edit = new UpdateSavingsRequest("  Summer trip  ", "plane", "12.50", account.Version);
        Assert.Equal(HttpStatusCode.NotFound, (await partner.PutAsJsonAsync(path, edit)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(path,
            new UpdateSavingsRequest(account.Name, null, null, 0))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await owner.PutAsJsonAsync(path, edit with { Icon = "unknown" })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await owner.PutAsJsonAsync(path, edit with { BalanceLimit = "0.001" })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await owner.PutAsJsonAsync(path, edit with { BalanceLimit = "0" })).StatusCode);
        var edited = await owner.PutAsJsonAsync(path, edit);
        edited.EnsureSuccessStatusCode();
        account = (await edited.Content.ReadFromJsonAsync<SavingsAccountDto>())!;
        Assert.Equal("Summer trip", account.Name);
        Assert.Equal("plane", account.Icon);
        Assert.Equal("12.5", account.BalanceLimit);
        Assert.Equal(edit.Version + 1, account.Version);
        Assert.Equal(account, await (await owner.PutAsJsonAsync(path, edit)).Content.ReadFromJsonAsync<SavingsAccountDto>());
        Assert.Equal(account, await (await owner.PostAsJsonAsync("/api/savings", create)).Content.ReadFromJsonAsync<SavingsAccountDto>());
        Assert.Equal(HttpStatusCode.Conflict,
            (await owner.PostAsJsonAsync("/api/savings", create with { Name = account.Name })).StatusCode);

        await ConnectSavingsPartners(owner, partner);
        var journal = path + "/entries";
        var entry = new SavingsEntryRequest(Guid.NewGuid(), "deposit", "20.05", new(2026, 12, 4), "Test deposit");
        (await partner.PostAsJsonAsync(journal, entry)).EnsureSuccessStatusCode();
        var current = (await partner.GetFromJsonAsync<SavingsEntryPage>(journal))!;
        Assert.Equal("20.05", current.Account.Balance);
        Assert.Equal("12.5", current.Account.BalanceLimit);
        Assert.Equal(entry.RequestId, Assert.Single(current.Items).Id);

        var remove = new UpdateSavingsRequest(account.Name, null, null, current.Account.Version);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PutAsJsonAsync(path, remove)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict,
            (await partner.PutAsJsonAsync(path, remove with { Version = account.Version })).StatusCode);
        var competing = await Task.WhenAll(partner.PutAsJsonAsync(path, remove),
            owner.PutAsJsonAsync(path, remove with { Name = "Another trip" }));
        Assert.Single(competing, response => response.StatusCode == HttpStatusCode.OK);
        Assert.Single(competing, response => response.StatusCode == HttpStatusCode.Conflict);
        var after = (await owner.GetFromJsonAsync<SavingsEntryPage>(journal))!;
        Assert.Null(after.Account.Icon);
        Assert.Null(after.Account.BalanceLimit);
        Assert.Equal(current.Account.Balance, after.Account.Balance);
        Assert.Equal(Assert.Single(current.Items) with { IsPartner = true }, Assert.Single(after.Items));
        Assert.Equal(after.Account, Assert.Single((await partner.GetFromJsonAsync<SavingsAccountsDto>("/api/savings"))!.Items));
    }
}
