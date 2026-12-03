using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ExpenseTracker.Api.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PersonalIncomeCategories : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Incomes_IncomeCategories_CategoryId",
                table: "Incomes");

            migrationBuilder.DropIndex(
                name: "IX_Incomes_CategoryId",
                table: "Incomes");

            migrationBuilder.DropIndex(
                name: "IX_IncomeCategories_ConnectionId",
                table: "IncomeCategories");

            migrationBuilder.DropIndex(
                name: "IX_IncomeCategories_UserId",
                table: "IncomeCategories");

            // Keep the original category for its owner and copy it once for each other author.
            // Move deleted records as well so their tombstones keep a valid ownership link.
            migrationBuilder.Sql("""
                WITH contributors AS MATERIALIZED (
                    SELECT pairs."CategoryId", pairs."UserId", gen_random_uuid() AS "CopyId"
                    FROM (
                        SELECT DISTINCT i."CategoryId", i."UserId"
                        FROM "Incomes" i
                        JOIN "IncomeCategories" c ON c."Id" = i."CategoryId"
                        WHERE i."UserId" <> c."UserId"
                    ) pairs
                ), copies AS (
                    INSERT INTO "IncomeCategories" ("Id", "UserId", "Name", "Icon", "CreateHash", "Deleted", "Version")
                    SELECT a."CopyId", a."UserId", c."Name", c."Icon", '', c."Deleted", 1
                    FROM contributors a
                    JOIN "IncomeCategories" c ON c."Id" = a."CategoryId"
                    RETURNING "Id"
                )
                UPDATE "Incomes" i
                SET "CategoryId" = a."CopyId"
                FROM contributors a
                JOIN copies c ON c."Id" = a."CopyId"
                WHERE i."CategoryId" = a."CategoryId" AND i."UserId" = a."UserId";
                """);

            migrationBuilder.DropColumn(
                name: "ConnectionId",
                table: "IncomeCategories");

            migrationBuilder.AddUniqueConstraint(
                name: "AK_IncomeCategories_UserId_Id",
                table: "IncomeCategories",
                columns: new[] { "UserId", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_Incomes_UserId_CategoryId",
                table: "Incomes",
                columns: new[] { "UserId", "CategoryId" });

            migrationBuilder.AddForeignKey(
                name: "FK_Incomes_IncomeCategories_UserId_CategoryId",
                table: "Incomes",
                columns: new[] { "UserId", "CategoryId" },
                principalTable: "IncomeCategories",
                principalColumns: new[] { "UserId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Personal categories and their records remain separate after a schema rollback.
            migrationBuilder.DropForeignKey(
                name: "FK_Incomes_IncomeCategories_UserId_CategoryId",
                table: "Incomes");

            migrationBuilder.DropIndex(
                name: "IX_Incomes_UserId_CategoryId",
                table: "Incomes");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_IncomeCategories_UserId_Id",
                table: "IncomeCategories");

            migrationBuilder.AddColumn<Guid>(
                name: "ConnectionId",
                table: "IncomeCategories",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Incomes_CategoryId",
                table: "Incomes",
                column: "CategoryId");

            migrationBuilder.CreateIndex(
                name: "IX_IncomeCategories_ConnectionId",
                table: "IncomeCategories",
                column: "ConnectionId");

            migrationBuilder.CreateIndex(
                name: "IX_IncomeCategories_UserId",
                table: "IncomeCategories",
                column: "UserId");

            migrationBuilder.AddForeignKey(
                name: "FK_Incomes_IncomeCategories_CategoryId",
                table: "Incomes",
                column: "CategoryId",
                principalTable: "IncomeCategories",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }
    }
}
