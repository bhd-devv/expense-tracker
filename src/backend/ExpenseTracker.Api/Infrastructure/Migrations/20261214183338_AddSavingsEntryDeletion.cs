using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ExpenseTracker.Api.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddSavingsEntryDeletion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "Deleted",
                table: "SavingsEntries",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $$
                BEGIN
                    IF EXISTS (SELECT FROM "SavingsEntries" WHERE "Deleted") THEN
                        RAISE EXCEPTION 'Cannot remove savings entry deletion markers after entries have been deleted';
                    END IF;
                END $$;
                """);
            migrationBuilder.DropColumn(
                name: "Deleted",
                table: "SavingsEntries");
        }
    }
}
