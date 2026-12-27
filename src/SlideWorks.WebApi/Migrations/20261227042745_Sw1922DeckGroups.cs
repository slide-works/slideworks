using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class Sw1922DeckGroups : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DeletedWithId",
                table: "Decks",
                type: "TEXT",
                maxLength: 12,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ParentId",
                table: "Decks",
                type: "TEXT",
                maxLength: 12,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "DeckFolders",
                columns: table => new
                {
                    Id = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                    OwnerId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Name = table.Column<string>(type: "TEXT", maxLength: 60, nullable: false),
                    CreatedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    DeletedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckFolders", x => x.Id);
                    table.CheckConstraint("CK_DeckFolders_Name_Length", "length(\"Name\") <= 60");
                    table.ForeignKey(
                        name: "FK_DeckFolders_Users_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DeckPlacements",
                columns: table => new
                {
                    UserId = table.Column<Guid>(type: "TEXT", nullable: false),
                    DeckId = table.Column<string>(type: "TEXT", nullable: false),
                    FolderId = table.Column<string>(type: "TEXT", nullable: true),
                    PinnedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckPlacements", x => new { x.UserId, x.DeckId });
                    table.ForeignKey(
                        name: "FK_DeckPlacements_DeckFolders_FolderId",
                        column: x => x.FolderId,
                        principalTable: "DeckFolders",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DeckPlacements_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DeckPlacements_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Decks_DeletedWithId",
                table: "Decks",
                column: "DeletedWithId");

            migrationBuilder.CreateIndex(
                name: "IX_Decks_ParentId",
                table: "Decks",
                column: "ParentId");

            migrationBuilder.CreateIndex(
                name: "IX_DeckFolders_OwnerId",
                table: "DeckFolders",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_DeckPlacements_DeckId",
                table: "DeckPlacements",
                column: "DeckId");

            migrationBuilder.CreateIndex(
                name: "IX_DeckPlacements_FolderId",
                table: "DeckPlacements",
                column: "FolderId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DeckPlacements");

            migrationBuilder.DropTable(
                name: "DeckFolders");

            migrationBuilder.DropIndex(
                name: "IX_Decks_DeletedWithId",
                table: "Decks");

            migrationBuilder.DropIndex(
                name: "IX_Decks_ParentId",
                table: "Decks");

            migrationBuilder.DropColumn(
                name: "DeletedWithId",
                table: "Decks");

            migrationBuilder.DropColumn(
                name: "ParentId",
                table: "Decks");
        }
    }
}
