using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class Sw1600PageFiles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "PageFiles",
                columns: table => new
                {
                    Id = table.Column<string>(type: "character varying(15)", maxLength: 15, nullable: false),
                    OwnerId = table.Column<Guid>(type: "uuid", nullable: false),
                    PageId = table.Column<string>(type: "character varying(15)", maxLength: 15, nullable: true),
                    Name = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    Bytes = table.Column<long>(type: "bigint", nullable: false),
                    Sha256 = table.Column<string>(type: "text", nullable: false),
                    IsText = table.Column<bool>(type: "boolean", nullable: false),
                    ContentType = table.Column<string>(type: "text", nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ChangedByName = table.Column<string>(type: "text", nullable: false),
                    ChangedVia = table.Column<string>(type: "text", nullable: false),
                    DeletedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PageFiles", x => x.Id);
                    table.CheckConstraint("CK_PageFiles_Bytes", "\"Bytes\" BETWEEN 0 AND 10485760");
                    table.CheckConstraint("CK_PageFiles_ChangedVia", "\"ChangedVia\" IN ('Web', 'Mcp')");
                    table.CheckConstraint("CK_PageFiles_Name_Length", "length(\"Name\") BETWEEN 1 AND 120");
                    table.CheckConstraint("CK_PageFiles_Position", "\"Position\" BETWEEN 0 AND 9");
                    table.ForeignKey(
                        name: "FK_PageFiles_Pages_PageId",
                        column: x => x.PageId,
                        principalTable: "Pages",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PageFileUploads",
                columns: table => new
                {
                    TokenHash = table.Column<string>(type: "text", nullable: false),
                    OwnerId = table.Column<Guid>(type: "uuid", nullable: false),
                    PageId = table.Column<string>(type: "character varying(15)", maxLength: 15, nullable: false),
                    Name = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    ChangedByName = table.Column<string>(type: "text", nullable: false),
                    ChangedVia = table.Column<string>(type: "text", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UsedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PageFileUploads", x => x.TokenHash);
                    table.CheckConstraint("CK_PageFileUploads_ChangedVia", "\"ChangedVia\" IN ('Web', 'Mcp')");
                    table.ForeignKey(
                        name: "FK_PageFileUploads_Pages_PageId",
                        column: x => x.PageId,
                        principalTable: "Pages",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PageFileDownloads",
                columns: table => new
                {
                    TokenHash = table.Column<string>(type: "text", nullable: false),
                    FileId = table.Column<string>(type: "character varying(15)", maxLength: 15, nullable: false),
                    PersonId = table.Column<Guid>(type: "uuid", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PageFileDownloads", x => x.TokenHash);
                    table.ForeignKey(
                        name: "FK_PageFileDownloads_PageFiles_FileId",
                        column: x => x.FileId,
                        principalTable: "PageFiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PageFileDownloads_FileId",
                table: "PageFileDownloads",
                column: "FileId");

            migrationBuilder.CreateIndex(
                name: "IX_PageFiles_PageId",
                table: "PageFiles",
                column: "PageId");

            migrationBuilder.CreateIndex(
                name: "IX_PageFileUploads_PageId",
                table: "PageFileUploads",
                column: "PageId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PageFileDownloads");

            migrationBuilder.DropTable(
                name: "PageFileUploads");

            migrationBuilder.DropTable(
                name: "PageFiles");
        }
    }
}
