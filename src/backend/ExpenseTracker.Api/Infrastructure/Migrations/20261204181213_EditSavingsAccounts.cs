using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ExpenseTracker.Api.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class EditSavingsAccounts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "BalanceLimit",
                table: "SavingsAccounts",
                type: "numeric(20,4)",
                precision: 20,
                scale: 4,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Icon",
                table: "SavingsAccounts",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OriginalName",
                table: "SavingsAccounts",
                type: "character varying(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "positive_savings_limit",
                table: "SavingsAccounts",
                sql: "\"BalanceLimit\" > 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "positive_savings_limit",
                table: "SavingsAccounts");

            migrationBuilder.DropColumn(
                name: "BalanceLimit",
                table: "SavingsAccounts");

            migrationBuilder.DropColumn(
                name: "Icon",
                table: "SavingsAccounts");

            migrationBuilder.DropColumn(
                name: "OriginalName",
                table: "SavingsAccounts");
        }
    }
}
