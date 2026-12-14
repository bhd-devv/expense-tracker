using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ExpenseTracker.Api.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class DeriveSavingsTotalsAndTrackBorrowing : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "valid_savings_kind",
                table: "SavingsEntries");

            migrationBuilder.DropCheckConstraint(
                name: "valid_savings_balance",
                table: "SavingsAccounts");

            migrationBuilder.DropColumn(
                name: "Added",
                table: "SavingsAccounts");

            migrationBuilder.DropColumn(
                name: "Spent",
                table: "SavingsAccounts");

            migrationBuilder.AddCheckConstraint(
                name: "valid_savings_kind",
                table: "SavingsEntries",
                sql: "\"Kind\" IN ('deposit', 'withdrawal', 'return', 'borrow', 'repayment')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $$
                BEGIN
                    IF EXISTS (SELECT FROM "SavingsEntries" WHERE "Kind" IN ('borrow', 'repayment')) THEN
                        RAISE EXCEPTION 'Cannot downgrade savings after loan or repayment entries have been recorded';
                    END IF;
                END $$;
                """);
            migrationBuilder.DropCheckConstraint(
                name: "valid_savings_kind",
                table: "SavingsEntries");

            migrationBuilder.AddColumn<decimal>(
                name: "Added",
                table: "SavingsAccounts",
                type: "numeric(28,4)",
                precision: 28,
                scale: 4,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "Spent",
                table: "SavingsAccounts",
                type: "numeric(28,4)",
                precision: 28,
                scale: 4,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.Sql("""
                UPDATE "SavingsAccounts" AS account
                SET "Added" = totals.added, "Spent" = totals.spent
                FROM (
                    SELECT "AccountId",
                           COALESCE(SUM("Amount") FILTER (WHERE "Kind" IN ('deposit', 'return')), 0) AS added,
                           COALESCE(SUM("Amount") FILTER (WHERE "Kind" = 'withdrawal'), 0) AS spent
                    FROM "SavingsEntries"
                    WHERE NOT "Deleted"
                    GROUP BY "AccountId"
                ) AS totals
                WHERE account."Id" = totals."AccountId";
                """);

            migrationBuilder.AddCheckConstraint(
                name: "valid_savings_kind",
                table: "SavingsEntries",
                sql: "\"Kind\" IN ('deposit', 'withdrawal', 'return')");

            migrationBuilder.AddCheckConstraint(
                name: "valid_savings_balance",
                table: "SavingsAccounts",
                sql: "\"Added\" >= 0 AND \"Spent\" >= 0 AND \"Spent\" <= \"Added\"");
        }
    }
}
