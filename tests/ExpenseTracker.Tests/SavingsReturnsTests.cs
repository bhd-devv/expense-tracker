using System.Net;
using System.Net.Http.Json;
using ExpenseTracker.Api.Features.Reports;
using ExpenseTracker.Api.Features.Savings;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
    [PostgresFact]
    public async Task DeletingSavingsEntriesReversesThemOnceAndProtectsTheSharedBalance()
    {
        await using var factory = await Factory();
        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var owner = await Browser(factory, telegramId);
        using var partner = await Browser(factory, telegramId + 1);
        using var outsider = await Browser(factory, telegramId + 2);
        var accountId = Guid.NewGuid();
        (await owner.PostAsJsonAsync("/api/savings", new CreateSavingsRequest(accountId, "Emergency fund", "UAH")))
            .EnsureSuccessStatusCode();
        await ConnectSavingsPartners(owner, partner);

        var path = $"/api/savings/{accountId}/entries";
        var deposit = new SavingsEntryRequest(Guid.NewGuid(), "deposit", "100.10", new(2026, 12, 14), "");
        var withdrawal = deposit with { RequestId = Guid.NewGuid(), Kind = "withdrawal", Amount = "90.05", Description = "Repairs" };
        var returning = deposit with { RequestId = Guid.NewGuid(), Kind = "return", Amount = "15.20" };
        (await owner.PostAsJsonAsync(path, deposit)).EnsureSuccessStatusCode();
        (await owner.PostAsJsonAsync(path, withdrawal)).EnsureSuccessStatusCode();
        (await partner.PostAsJsonAsync(path, returning)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.NotFound, (await outsider.DeleteAsync($"{path}/{withdrawal.RequestId}")).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await partner.DeleteAsync($"{path}/{deposit.RequestId}")).StatusCode);
        var rejected = (await owner.GetFromJsonAsync<SavingsEntryPage>(path))!;
        Assert.Equal("25.25", rejected.Account.Balance);
        Assert.Equal(3, rejected.Items.Count);

        var responses = await Task.WhenAll(
            partner.DeleteAsync($"{path}/{withdrawal.RequestId}"),
            owner.DeleteAsync($"{path}/{withdrawal.RequestId}"));
        Assert.All(responses, response => Assert.Equal(HttpStatusCode.NoContent, response.StatusCode));
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(path, withdrawal)).StatusCode);
        var afterWithdrawal = (await partner.GetFromJsonAsync<SavingsEntryPage>(path))!;
        Assert.Equal("115.3", afterWithdrawal.Account.Balance);
        Assert.Equal("0", afterWithdrawal.Account.Spent);
        Assert.Equal(rejected.Account.Version + 1, afterWithdrawal.Account.Version);

        (await owner.DeleteAsync($"{path}/{returning.RequestId}")).EnsureSuccessStatusCode();
        var afterReturn = (await owner.GetFromJsonAsync<SavingsEntryPage>(path))!;
        Assert.Equal("100.1", afterReturn.Account.Added);
        Assert.Equal(deposit.RequestId, Assert.Single(afterReturn.Items).Id);
        (await partner.DeleteAsync($"{path}/{deposit.RequestId}")).EnsureSuccessStatusCode();
        var empty = (await partner.GetFromJsonAsync<SavingsEntryPage>(path))!;
        Assert.Equal("0", empty.Account.Balance);
        Assert.Empty(empty.Items);
    }

    [PostgresFact]
    public async Task SavingsReturnsRestoreTheBalanceAndAttributeSharedJournalEntries()
    {
        await using var factory = await Factory();
        var telegramId = Random.Shared.NextInt64(10_000_000_000, 90_000_000_000);
        using var owner = await Browser(factory, telegramId);
        using var partner = await Browser(factory, telegramId + 1);
        var accountId = Guid.NewGuid();
        (await owner.PostAsJsonAsync("/api/savings", new CreateSavingsRequest(accountId, "Emergency fund", "UAH")))
            .EnsureSuccessStatusCode();
        var path = $"/api/savings/{accountId}/entries";
        var deposit = new SavingsEntryRequest(Guid.NewGuid(), "deposit", "100.10", new(2026, 12, 14), "");
        (await owner.PostAsJsonAsync(path, deposit)).EnsureSuccessStatusCode();
        var legacyWithdrawal = deposit with { RequestId = Guid.NewGuid(), Kind = "withdrawal", Amount = "1" };
        var personal = await owner.PostAsJsonAsync(path, legacyWithdrawal);
        personal.EnsureSuccessStatusCode();
        Assert.Null((await personal.Content.ReadFromJsonAsync<SavingsEntryDto>())!.IsPartner);

        await ConnectSavingsPartners(owner, partner);
        (await owner.PostAsJsonAsync(path, legacyWithdrawal)).EnsureSuccessStatusCode();
        var expensesBefore = await owner.GetFromJsonAsync<ReportDto>("/api/reports?from=2026-12-01&to=2026-12-31");
        var incomesBefore = await owner.GetFromJsonAsync<ReportDto>("/api/income-reports?from=2026-12-01&to=2026-12-31");
        var withdrawal = deposit with { RequestId = Guid.NewGuid(), Kind = "withdrawal", Amount = "40.05", Description = "  Repairs  " };
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await partner.PostAsJsonAsync(path, withdrawal with { Description = "   " })).StatusCode);
        (await partner.PostAsJsonAsync(path, withdrawal)).EnsureSuccessStatusCode();

        var returning = deposit with { RequestId = Guid.NewGuid(), Kind = "return", Amount = "15.20", Description = "Repair refund" };
        var returned = await owner.PostAsJsonAsync(path, returning);
        returned.EnsureSuccessStatusCode();
        var entry = (await returned.Content.ReadFromJsonAsync<SavingsEntryDto>())!;
        Assert.Equal("return", entry.Kind);
        Assert.Equal(false, entry.IsPartner);
        Assert.Equal(entry, await (await owner.PostAsJsonAsync(path, returning)).Content.ReadFromJsonAsync<SavingsEntryDto>());
        Assert.Equal(HttpStatusCode.Conflict, (await partner.PostAsJsonAsync(path, returning)).StatusCode);

        var ownerPage = (await owner.GetFromJsonAsync<SavingsEntryPage>(path))!;
        var partnerPage = (await partner.GetFromJsonAsync<SavingsEntryPage>(path))!;
        Assert.Equal("74.25", ownerPage.Account.Balance);
        Assert.Equal(4, ownerPage.Items.Count);
        Assert.Equal(ownerPage.Account, partnerPage.Account);
        var taken = Assert.Single(ownerPage.Items, item => item.Id == withdrawal.RequestId);
        Assert.Equal("Repairs", taken.Description);
        Assert.Equal(true, taken.IsPartner);
        Assert.Equal(taken with { IsPartner = false }, Assert.Single(partnerPage.Items, item => item.Id == withdrawal.RequestId));
        Assert.Equal(entry with { IsPartner = true }, Assert.Single(partnerPage.Items, item => item.Id == returning.RequestId));
        var expensesAfter = await owner.GetFromJsonAsync<ReportDto>("/api/reports?from=2026-12-01&to=2026-12-31");
        var incomesAfter = await owner.GetFromJsonAsync<ReportDto>("/api/income-reports?from=2026-12-01&to=2026-12-31");
        Assert.Equal(expensesBefore!.Totals, expensesAfter!.Totals);
        Assert.Equal(expensesBefore.Categories, expensesAfter.Categories);
        Assert.Equal(incomesBefore!.Totals, incomesAfter!.Totals);
        Assert.Equal(incomesBefore.Categories, incomesAfter.Categories);
    }
}
