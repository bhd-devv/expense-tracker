using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ExpenseTracker.Api.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class LinkSharedExpenseCategories : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "CategoriesSynchronized",
                table: "ExpenseSharingMembers",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<Guid>(
                name: "SharingKey",
                table: "Categories",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Categories_UserId_SharingKey",
                table: "Categories",
                columns: new[] { "UserId", "SharingKey" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Categories_UserId_SharingKey",
                table: "Categories");

            migrationBuilder.DropColumn(
                name: "CategoriesSynchronized",
                table: "ExpenseSharingMembers");

            migrationBuilder.DropColumn(
                name: "SharingKey",
                table: "Categories");
        }
    }
}
