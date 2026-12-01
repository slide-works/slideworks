using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class LineCleanup : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CleanupModelId",
                table: "CaptionLines",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "CleanupMs",
                table: "CaptionLines",
                type: "INTEGER",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "CleanupOutcome",
                table: "CaptionLines",
                type: "TEXT",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "DeckCorrections",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    DeckId = table.Column<string>(type: "TEXT", nullable: false),
                    Heard = table.Column<string>(type: "TEXT", nullable: false),
                    Meant = table.Column<string>(type: "TEXT", nullable: false),
                    Position = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckCorrections", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DeckCorrections_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.AddCheckConstraint(
                name: "CK_CaptionLines_CleanupOutcome",
                table: "CaptionLines",
                sql: "\"CleanupOutcome\" IS NULL OR \"CleanupOutcome\" IN ('Off', 'Cleaned', 'Unchanged', 'Empty', 'TimedOut', 'Failed')");

            migrationBuilder.CreateIndex(
                name: "IX_DeckCorrections_DeckId_Position",
                table: "DeckCorrections",
                columns: new[] { "DeckId", "Position" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DeckCorrections");

            migrationBuilder.DropCheckConstraint(
                name: "CK_CaptionLines_CleanupOutcome",
                table: "CaptionLines");

            migrationBuilder.DropColumn(
                name: "CleanupModelId",
                table: "CaptionLines");

            migrationBuilder.DropColumn(
                name: "CleanupMs",
                table: "CaptionLines");

            migrationBuilder.DropColumn(
                name: "CleanupOutcome",
                table: "CaptionLines");
        }
    }
}
