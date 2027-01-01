using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class Sw569DeckFiles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DeckFiles",
                columns: table => new
                {
                    Id = table.Column<string>(type: "TEXT", maxLength: 15, nullable: false),
                    DeckId = table.Column<string>(type: "TEXT", maxLength: 12, nullable: false),
                    Name = table.Column<string>(type: "TEXT", maxLength: 120, nullable: false),
                    NameKey = table.Column<string>(type: "TEXT", maxLength: 120, nullable: false),
                    ToAudience = table.Column<bool>(type: "INTEGER", nullable: false),
                    Note = table.Column<string>(type: "TEXT", maxLength: 300, nullable: true),
                    CurrentVersion = table.Column<int>(type: "INTEGER", nullable: false),
                    CreatedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    RemovedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckFiles", x => x.Id);
                    table.CheckConstraint("CK_DeckFiles_CurrentVersion", "\"CurrentVersion\" >= 1");
                    table.CheckConstraint("CK_DeckFiles_Name_Length", "length(\"Name\") BETWEEN 1 AND 120");
                    table.CheckConstraint("CK_DeckFiles_Note_Length", "\"Note\" IS NULL OR length(\"Note\") <= 300");
                    table.ForeignKey(
                        name: "FK_DeckFiles_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DeckFileUploads",
                columns: table => new
                {
                    TokenHash = table.Column<string>(type: "TEXT", nullable: false),
                    DeckId = table.Column<string>(type: "TEXT", maxLength: 12, nullable: false),
                    FileId = table.Column<string>(type: "TEXT", maxLength: 15, nullable: false),
                    Replaces = table.Column<bool>(type: "INTEGER", nullable: false),
                    Name = table.Column<string>(type: "TEXT", maxLength: 120, nullable: false),
                    Note = table.Column<string>(type: "TEXT", maxLength: 300, nullable: true),
                    SlideIdsJson = table.Column<string>(type: "TEXT", nullable: true),
                    ToAudience = table.Column<bool>(type: "INTEGER", nullable: true),
                    UserId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ActorName = table.Column<string>(type: "TEXT", nullable: false),
                    ExpiresAt = table.Column<long>(type: "INTEGER", nullable: false),
                    UsedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckFileUploads", x => x.TokenHash);
                    table.ForeignKey(
                        name: "FK_DeckFileUploads_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DeckFileSlides",
                columns: table => new
                {
                    FileId = table.Column<string>(type: "TEXT", maxLength: 15, nullable: false),
                    SlideId = table.Column<Guid>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckFileSlides", x => new { x.FileId, x.SlideId });
                    table.ForeignKey(
                        name: "FK_DeckFileSlides_DeckFiles_FileId",
                        column: x => x.FileId,
                        principalTable: "DeckFiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DeckFileSlides_Slides_SlideId",
                        column: x => x.SlideId,
                        principalTable: "Slides",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DeckFileVersions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    FileId = table.Column<string>(type: "TEXT", maxLength: 15, nullable: false),
                    Number = table.Column<int>(type: "INTEGER", nullable: false),
                    Bytes = table.Column<long>(type: "INTEGER", nullable: false),
                    Sha256 = table.Column<string>(type: "TEXT", maxLength: 64, nullable: false),
                    CreatedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    ActorName = table.Column<string>(type: "TEXT", nullable: false),
                    ActorKind = table.Column<string>(type: "TEXT", nullable: false),
                    ActorUserId = table.Column<Guid>(type: "TEXT", nullable: true),
                    Via = table.Column<string>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckFileVersions", x => x.Id);
                    table.CheckConstraint("CK_DeckFileVersions_ActorKind", "\"ActorKind\" IN ('Person', 'Agent')");
                    table.CheckConstraint("CK_DeckFileVersions_Bytes", "\"Bytes\" BETWEEN 1 AND 52428800");
                    table.CheckConstraint("CK_DeckFileVersions_Number", "\"Number\" >= 1");
                    table.CheckConstraint("CK_DeckFileVersions_Via", "\"Via\" IN ('Web', 'Mcp')");
                    table.ForeignKey(
                        name: "FK_DeckFileVersions_DeckFiles_FileId",
                        column: x => x.FileId,
                        principalTable: "DeckFiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DeckFileDownloads",
                columns: table => new
                {
                    TokenHash = table.Column<string>(type: "TEXT", nullable: false),
                    FileId = table.Column<string>(type: "TEXT", maxLength: 15, nullable: false),
                    VersionId = table.Column<Guid>(type: "TEXT", nullable: false),
                    UserId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ExpiresAt = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckFileDownloads", x => x.TokenHash);
                    table.ForeignKey(
                        name: "FK_DeckFileDownloads_DeckFileVersions_VersionId",
                        column: x => x.VersionId,
                        principalTable: "DeckFileVersions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DeckFileDownloads_DeckFiles_FileId",
                        column: x => x.FileId,
                        principalTable: "DeckFiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DeckFileDownloads_FileId",
                table: "DeckFileDownloads",
                column: "FileId");

            migrationBuilder.CreateIndex(
                name: "IX_DeckFileDownloads_VersionId",
                table: "DeckFileDownloads",
                column: "VersionId");

            migrationBuilder.CreateIndex(
                name: "IX_DeckFiles_DeckId_NameKey",
                table: "DeckFiles",
                columns: new[] { "DeckId", "NameKey" },
                unique: true,
                filter: "\"RemovedAt\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_DeckFileSlides_SlideId",
                table: "DeckFileSlides",
                column: "SlideId");

            migrationBuilder.CreateIndex(
                name: "IX_DeckFileUploads_DeckId",
                table: "DeckFileUploads",
                column: "DeckId");

            migrationBuilder.CreateIndex(
                name: "IX_DeckFileVersions_FileId_Number",
                table: "DeckFileVersions",
                columns: new[] { "FileId", "Number" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DeckFileDownloads");

            migrationBuilder.DropTable(
                name: "DeckFileSlides");

            migrationBuilder.DropTable(
                name: "DeckFileUploads");

            migrationBuilder.DropTable(
                name: "DeckFileVersions");

            migrationBuilder.DropTable(
                name: "DeckFiles");
        }
    }
}
