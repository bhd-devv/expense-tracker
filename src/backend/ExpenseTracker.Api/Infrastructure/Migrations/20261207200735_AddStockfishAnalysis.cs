using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ExpenseTracker.Api.Infrastructure.Migrations
{
    public partial class AddStockfishAnalysis : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE "ChessGames"
                SET "AnalysisJson" = NULL, "Status" = 'failed',
                    "ErrorCode" = 'chess_engine_reanalysis_required', "LeaseUntil" = NULL,
                    "Version" = "Version" + 1
                WHERE "Status" IN ('ready', 'processing') OR "AnalysisJson" IS NOT NULL;
                """);

            migrationBuilder.DropColumn(name: "Language", table: "ChessGames");
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE "ChessGames"
                SET "AnalysisJson" = NULL, "Status" = 'failed', "ErrorCode" = NULL,
                    "LeaseUntil" = NULL, "Version" = "Version" + 1
                WHERE "Status" IN ('ready', 'processing') OR "AnalysisJson" IS NOT NULL;
                """);

            migrationBuilder.AddColumn<string>(
                name: "Language", table: "ChessGames", type: "character varying(2)",
                maxLength: 2, nullable: false, defaultValue: "uk");
        }
    }
}
