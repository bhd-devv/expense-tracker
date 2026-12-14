using System.Net;
using System.Net.Http.Json;
using ExpenseTracker.Api.Features.Reports;
using ExpenseTracker.Api.Features.Savings;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed partial class PostgresTests
{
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
