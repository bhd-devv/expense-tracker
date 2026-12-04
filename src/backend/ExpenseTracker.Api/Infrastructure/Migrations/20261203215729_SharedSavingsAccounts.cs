using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ExpenseTracker.Api.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class SharedSavingsAccounts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_SavingsEntries_SavingsAccounts_UserId_AccountId",
                table: "SavingsEntries");

            migrationBuilder.DropIndex(
                name: "IX_SavingsEntries_UserId_AccountId_Date_CreatedAt_Id",
                table: "SavingsEntries");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_SavingsAccounts_UserId_Id",
                table: "SavingsAccounts");

            migrationBuilder.AddColumn<Guid>(
                name: "ConnectionId",
                table: "SavingsAccounts",
                type: "uuid",
                nullable: true);

            migrationBuilder.Sql("""
                UPDATE "SavingsAccounts" AS account
                SET "Currency" = owner."Currency",
                    "ConnectionId" = (
                        SELECT member."ConnectionId"
                        FROM "ExpenseSharingMembers" AS member
                        WHERE member."UserId" = owner."Id"
                          AND EXISTS (
                              SELECT 1 FROM "ExpenseSharingMembers" AS partner
                              WHERE partner."ConnectionId" = member."ConnectionId"
                                AND partner."UserId" <> member."UserId"
                          )
                    )
                FROM "Users" AS owner
                WHERE owner."Id" = account."UserId";
                """);

            migrationBuilder.CreateIndex(
                name: "IX_SavingsEntries_AccountId_Date_CreatedAt_Id",
                table: "SavingsEntries",
                columns: new[] { "AccountId", "Date", "CreatedAt", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_SavingsEntries_UserId",
                table: "SavingsEntries",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_SavingsAccounts_ConnectionId_Deleted",
                table: "SavingsAccounts",
                columns: new[] { "ConnectionId", "Deleted" });

            migrationBuilder.CreateIndex(
                name: "IX_SavingsAccounts_UserId",
                table: "SavingsAccounts",
                column: "UserId");

            migrationBuilder.AddForeignKey(
                name: "FK_SavingsEntries_SavingsAccounts_AccountId",
                table: "SavingsEntries",
                column: "AccountId",
                principalTable: "SavingsAccounts",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_SavingsEntries_Users_UserId",
                table: "SavingsEntries",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder) =>
            throw new NotSupportedException("A shared savings journal cannot be converted back to personal accounts. Restore a backup to roll back.");
    }
}
