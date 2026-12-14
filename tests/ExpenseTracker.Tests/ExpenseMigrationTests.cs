using ExpenseTracker.Api.Features.ExpenseSharing;
using ExpenseTracker.Api.Features.Savings;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed class ExpenseMigrationTests
{
    /// <summary>
    /// Inserts a user with the columns that existed in early December 2026 migrations.
    /// The current EF model has later columns (such as ChessUsername), so
    /// <c>SaveChanges</c> cannot seed a schema that is migrated only part of the way.
    /// </summary>
    static async Task<(Guid Id, long TelegramId)> AddLegacyUser(Database db, long telegramId, string currency = "UAH")
    {
        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "Users" ("Id", "TelegramId", "Language", "Theme", "TimeZone", "Currency", "AiConsent", "InputMode", "Version")
            VALUES ({id}, {telegramId}, 'uk', 'auto', 'Europe/Kyiv', {currency}, true, 'ai', 1)
            """);
        return (id, telegramId);
    }

    [PostgresFact]
    public async Task SharedSavingsMigrationPreservesLegacyBalancesAndJournals()
    {
        var connection = Environment.GetEnvironmentVariable("EXPENSE_TEST_DATABASE") ?? throw new InvalidOperationException();
        var settings = new NpgsqlConnectionStringBuilder(connection);
        if (!(settings.Database ?? "").EndsWith("_test", StringComparison.Ordinal))
            throw new InvalidOperationException("Migration tests require a database ending in _test");
        var schema = "migration_" + Guid.NewGuid().ToString("N");
        await using var admin = new NpgsqlConnection(connection);
        await admin.OpenAsync();
        await using (var create = new NpgsqlCommand($"CREATE SCHEMA \"{schema}\"", admin))
            await create.ExecuteNonQueryAsync();
        try
        {
            settings.SearchPath = schema;
            await using var db = new Database(new DbContextOptionsBuilder<Database>().UseNpgsql(settings.ConnectionString).Options);
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync("20261203192502_PersonalIncomeCategories");
            var first = await AddLegacyUser(db, 42, "EUR");
            var partner = await AddLegacyUser(db, 43, "USD");
            var unpaired = await AddLegacyUser(db, 44);
            var connectionId = Guid.NewGuid();
            var accountId = Guid.NewGuid();
            var partnerAccountId = Guid.NewGuid();
            var unpairedAccountId = Guid.NewGuid();
            var entryId = Guid.NewGuid();
            var date = new DateOnly(2026, 12, 3);
            var createdAt = DateTimeOffset.UtcNow;
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "ExpenseSharingMembers" ("UserId", "ConnectionId")
                VALUES ({first.Id}, {connectionId}), ({partner.Id}, {connectionId});
                INSERT INTO "SavingsAccounts" ("Id", "UserId", "Name", "Currency", "Added", "Spent", "Version", "Deleted")
                VALUES ({accountId}, {first.Id}, 'Holiday', 'UAH', 99.00, 0, 2, false),
                       ({partnerAccountId}, {partner.Id}, 'Holiday', 'UAH', 0, 0, 3, true),
                       ({unpairedAccountId}, {unpaired.Id}, 'Unpaired', 'UAH', 0, 0, 1, false);
                INSERT INTO "SavingsEntries" ("Id", "UserId", "AccountId", "Kind", "Amount", "Date", "Description", "CreatedAt")
                VALUES ({entryId}, {first.Id}, {accountId}, 'deposit', 15.50, {date}, 'Legacy deposit', {createdAt});
                """);

            await migrator.MigrateAsync();

            var accounts = await db.SavingsAccounts.ToDictionaryAsync(x => x.Id);
            Assert.Equal(3, accounts.Count);
            Assert.Equal(connectionId, accounts[accountId].ConnectionId);
            Assert.Equal(connectionId, accounts[partnerAccountId].ConnectionId);
            Assert.Null(accounts[unpairedAccountId].ConnectionId);
            Assert.Equal("EUR", accounts[accountId].Currency);
            Assert.Equal("USD", accounts[partnerAccountId].Currency);
            var user = await db.Users.SingleAsync(x => x.Id == first.Id);
            var savings = new SavingsService(db, TimeProvider.System, new Partnerships(db));
            var summary = Assert.Single((await savings.List(user, default)).Items);
            Assert.Equal("15.5", summary.Added);
            Assert.Equal("15.5", summary.Balance);
            Assert.Equal("0", summary.Debt);
            Assert.True(accounts[partnerAccountId].Deleted);
            Assert.Equal(3, accounts[partnerAccountId].Version);
            var entry = await db.SavingsEntries.SingleAsync();
            Assert.Equal(entryId, entry.Id);
            Assert.Equal(first.Id, entry.UserId);
            Assert.Equal(accountId, entry.AccountId);
            Assert.Equal(15.50m, entry.Amount);
            Assert.Equal(date, entry.Date);
        }
        finally
        {
            await using var drop = new NpgsqlCommand($"DROP SCHEMA \"{schema}\" CASCADE", admin);
            await drop.ExecuteNonQueryAsync();
        }
    }

    [PostgresFact]
    public async Task PersonalIncomeCategoriesPreserveEachAuthorsRecordsAndTombstones()
    {
        var connection = Environment.GetEnvironmentVariable("EXPENSE_TEST_DATABASE") ?? throw new InvalidOperationException();
        var settings = new NpgsqlConnectionStringBuilder(connection);
        if (!(settings.Database ?? "").EndsWith("_test", StringComparison.Ordinal))
            throw new InvalidOperationException("Migration tests require a database ending in _test");
        var schema = "migration_" + Guid.NewGuid().ToString("N");
        await using var admin = new NpgsqlConnection(connection);
        await admin.OpenAsync();
        await using (var create = new NpgsqlCommand($"CREATE SCHEMA \"{schema}\"", admin))
            await create.ExecuteNonQueryAsync();
        try
        {
            settings.SearchPath = schema;
            await using var db = new Database(new DbContextOptionsBuilder<Database>().UseNpgsql(settings.ConnectionString).Options);
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync("20261203183854_SoftDeleteExpenseRecords");
            var owner = await AddLegacyUser(db, 42);
            var contributor = await AddLegacyUser(db, 43);
            var connectionId = Guid.NewGuid();
            var categoryId = Guid.NewGuid();
            var personalId = Guid.NewGuid();
            var ownedId = Guid.NewGuid();
            var contributionId = Guid.NewGuid();
            var deletedId = Guid.NewGuid();
            var date = new DateOnly(2026, 12, 3);
            var now = DateTimeOffset.UtcNow;
            var fingerprint = new string('a', 64);
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "IncomeCategories" ("Id", "UserId", "ConnectionId", "Name", "Icon", "CreateHash", "Deleted", "Version")
                VALUES ({categoryId}, {owner.Id}, {connectionId}, 'Former shared income', 'tags', {fingerprint}, false, 3),
                       ({personalId}, {contributor.Id}, NULL, 'Personal income', 'tags', '', false, 1);
                INSERT INTO "Incomes" ("Id", "UserId", "CategoryId", "Amount", "Description", "Date", "CreatedAt", "CreateHash", "Deleted", "Version")
                VALUES ({ownedId}, {owner.Id}, {categoryId}, 1.25, 'Owned', {date}, {now}, '', false, 1),
                       ({contributionId}, {contributor.Id}, {categoryId}, 2.50, 'Contribution', {date}, {now}, {fingerprint}, false, 2),
                       ({deletedId}, {contributor.Id}, {categoryId}, 3.75, 'Deleted', {date}, {now}, '', true, 4);
                """);

            await migrator.MigrateAsync();

            var categories = await db.IncomeCategories.ToListAsync();
            Assert.Equal(3, categories.Count);
            var original = Assert.Single(categories, x => x.Id == categoryId);
            Assert.Equal(owner.Id, original.UserId);
            Assert.Equal(3, original.Version);
            var copy = Assert.Single(categories, x => x.UserId == contributor.Id && x.Id != personalId);
            Assert.Equal(original.Name, copy.Name);
            Assert.Equal(original.Icon, copy.Icon);
            var incomes = await db.Incomes.ToDictionaryAsync(x => x.Id);
            Assert.Equal(categoryId, incomes[ownedId].CategoryId);
            Assert.Equal(copy.Id, incomes[contributionId].CategoryId);
            Assert.Equal(contributor.Id, incomes[contributionId].UserId);
            Assert.Equal(2.50m, incomes[contributionId].Amount);
            Assert.Equal(date, incomes[contributionId].Date);
            Assert.Equal(fingerprint, incomes[contributionId].CreateHash);
            Assert.Equal(2, incomes[contributionId].Version);
            Assert.Equal(copy.Id, incomes[deletedId].CategoryId);
            Assert.True(incomes[deletedId].Deleted);
            Assert.Equal(4, incomes[deletedId].Version);

            var error = await Assert.ThrowsAsync<PostgresException>(() => db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE "Incomes" SET "CategoryId" = {original.Id} WHERE "Id" = {contributionId}
                """));
            Assert.Equal(PostgresErrorCodes.ForeignKeyViolation, error.SqlState);
        }
        finally
        {
            await using var drop = new NpgsqlCommand($"DROP SCHEMA \"{schema}\" CASCADE", admin);
            await drop.ExecuteNonQueryAsync();
        }
    }

    [PostgresFact]
    public async Task RemovingFinancialAccountsPreservesExpensesDraftCurrenciesAndSeedReceipts()
    {
        var connection = Environment.GetEnvironmentVariable("EXPENSE_TEST_DATABASE") ?? throw new InvalidOperationException();
        var settings = new NpgsqlConnectionStringBuilder(connection);
        if (!(settings.Database ?? "").EndsWith("_test", StringComparison.Ordinal))
            throw new InvalidOperationException("Migration tests require a database ending in _test");
        var schema = "migration_" + Guid.NewGuid().ToString("N");
        await using var admin = new NpgsqlConnection(connection);
        await admin.OpenAsync();
        // The identifier consists solely of a fixed prefix and a generated hexadecimal GUID.
        await using (var create = new NpgsqlCommand($"CREATE SCHEMA \"{schema}\"", admin))
            await create.ExecuteNonQueryAsync();
        try
        {
            settings.SearchPath = schema;
            await using var db = new Database(new DbContextOptionsBuilder<Database>().UseNpgsql(settings.ConnectionString).Options);
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync("20261101195658_AddDemoSeeds");
            var userId = Guid.NewGuid();
            var accountId = Guid.NewGuid();
            var categoryId = Guid.NewGuid();
            var expenseId = Guid.NewGuid();
            var linkedDraftId = Guid.NewGuid();
            var unlinkedDraftId = Guid.NewGuid();
            var day = new DateOnly(2026, 10, 12);
            var now = DateTimeOffset.UtcNow;
            var expires = now.AddMinutes(30);
            var fingerprint = new string('a', 64);
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "Users" ("Id", "TelegramId", "Language", "Theme", "TimeZone", "Currency", "DefaultAccountId", "AiConsent", "Version")
                VALUES ({userId}, {42L}, 'uk', 'auto', 'Europe/Kyiv', 'GBP', {accountId}, false, 1);
                INSERT INTO "Accounts" ("Id", "UserId", "Name", "Currency", "Archived", "Version")
                VALUES ({accountId}, {userId}, 'Legacy', 'EUR', false, 1);
                INSERT INTO "Categories" ("Id", "UserId", "Name", "Code", "Archived", "Version")
                VALUES ({categoryId}, {userId}, 'Food', 'food', false, 1);
                INSERT INTO "Expenses" ("Id", "UserId", "AccountId", "CategoryId", "Amount", "Currency", "Description", "Date", "Source", "Version", "CreatedAt")
                VALUES ({expenseId}, {userId}, {accountId}, {categoryId}, {12.34m}, 'EUR', 'Synthetic lunch', {day}, 'bot', 3, {now});
                INSERT INTO "Drafts" ("Id", "UserId", "RequestId", "InputHash", "Source", "InputKind", "Transcript", "Amount", "Description", "AccountId", "CategoryId", "Date", "Status", "Version", "ExpiresAt")
                VALUES ({linkedDraftId}, {userId}, {Guid.NewGuid()}, {fingerprint + ":" + accountId}, 'bot', 'text', 'Synthetic', {5m}, 'Synthetic', {accountId}, {categoryId}, {day}, 'ready', 2, {expires}),
                       ({unlinkedDraftId}, {userId}, {Guid.NewGuid()}, {fingerprint + ":"}, 'mini_app', 'text', 'Synthetic', NULL, '', NULL, NULL, {day}, 'failed', 2, {expires});
                INSERT INTO "DemoSeeds" ("UserId", "Period", "ExpenseCount", "CreatedAt")
                VALUES ({userId}, {new DateOnly(2026, 10, 1)}, 70, {now});
                INSERT INTO "Conversations" ("UserId", "State", "EntityId", "Field", "Version", "ExpiresAt")
                VALUES ({userId}, 'record', {linkedDraftId.ToString()}, 'd.accountId.2', 4, {expires});
                """);
            await migrator.MigrateAsync();
            var expense = await db.Expenses.SingleAsync();
            Assert.Equal(expenseId, expense.Id);
            Assert.Equal(12.34m, expense.Amount);
            Assert.Equal("EUR", expense.Currency);
            Assert.Equal(day, expense.Date);
            Assert.Equal(3, expense.Version);
            var drafts = await db.Drafts.ToDictionaryAsync(x => x.Id);
            Assert.Equal("EUR", drafts[linkedDraftId].Currency);
            Assert.Equal("GBP", drafts[unlinkedDraftId].Currency);
            Assert.All(drafts.Values, draft => Assert.Equal(fingerprint, draft.InputHash));
            Assert.Equal("GBP", (await db.Users.SingleAsync()).Currency);
            Assert.Equal(70, (await db.DemoSeeds.SingleAsync()).ExpenseCount);
            var conversation = await db.Conversations.SingleAsync();
            Assert.Equal("idle", conversation.State);
            Assert.Null(conversation.EntityId);
            Assert.Null(conversation.Field);
            Assert.Equal(5, conversation.Version);
            var obsoleteColumns = await db.Database.SqlQuery<int>($"""
                SELECT count(*)::integer AS "Value" FROM information_schema.columns
                WHERE table_schema = {schema}
                  AND (table_name = 'Accounts' OR (table_name IN ('Expenses', 'Drafts', 'Users')
                       AND column_name IN ('AccountId', 'DefaultAccountId')))
                """).SingleAsync();
            Assert.Equal(0, obsoleteColumns);
        }
        finally
        {
            await using var drop = new NpgsqlCommand($"DROP SCHEMA \"{schema}\" CASCADE", admin);
            await drop.ExecuteNonQueryAsync();
        }
    }
}
