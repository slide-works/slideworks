using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class Sw569Handouts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DeckFileGuestLinks",
                columns: table => new
                {
                    TokenHash = table.Column<string>(type: "text", nullable: false),
                    FileId = table.Column<string>(type: "character varying(15)", maxLength: 15, nullable: false),
                    GuestId = table.Column<string>(type: "text", nullable: false),
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckFileGuestLinks", x => x.TokenHash);
                    table.ForeignKey(
                        name: "FK_DeckFileGuestLinks_AudienceSessions_SessionId",
                        column: x => x.SessionId,
                        principalTable: "AudienceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DeckFileGuestLinks_DeckFiles_FileId",
                        column: x => x.FileId,
                        principalTable: "DeckFiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DeckFileHandouts",
                columns: table => new
                {
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    FileId = table.Column<string>(type: "character varying(15)", maxLength: 15, nullable: false),
                    At = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckFileHandouts", x => new { x.SessionId, x.FileId });
                    table.ForeignKey(
                        name: "FK_DeckFileHandouts_AudienceSessions_SessionId",
                        column: x => x.SessionId,
                        principalTable: "AudienceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DeckFileHandouts_DeckFiles_FileId",
                        column: x => x.FileId,
                        principalTable: "DeckFiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DeckFileGuestLinks_FileId",
                table: "DeckFileGuestLinks",
                column: "FileId");

            migrationBuilder.CreateIndex(
                name: "IX_DeckFileGuestLinks_SessionId",
                table: "DeckFileGuestLinks",
                column: "SessionId");

            migrationBuilder.CreateIndex(
                name: "IX_DeckFileHandouts_FileId",
                table: "DeckFileHandouts",
                column: "FileId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DeckFileGuestLinks");

            migrationBuilder.DropTable(
                name: "DeckFileHandouts");
        }
    }
}
