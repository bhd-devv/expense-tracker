using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ExpenseTracker.Api.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddSavingsReturns : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "valid_savings_kind",
                table: "SavingsEntries");

            migrationBuilder.AddCheckConstraint(
                name: "valid_savings_kind",
                table: "SavingsEntries",
                sql: "\"Kind\" IN ('deposit', 'withdrawal', 'return')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "valid_savings_kind",
                table: "SavingsEntries");

            migrationBuilder.AddCheckConstraint(
                name: "valid_savings_kind",
                table: "SavingsEntries",
                sql: "\"Kind\" IN ('deposit', 'withdrawal')");
        }
    }
}
