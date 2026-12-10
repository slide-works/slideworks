using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class AddPlaybooks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Playbooks",
                columns: table => new
                {
                    Id = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                    OwnerId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Name = table.Column<string>(type: "TEXT", maxLength: 80, nullable: false),
                    ShortName = table.Column<string>(type: "TEXT", maxLength: 40, nullable: false),
                    Purpose = table.Column<string>(type: "TEXT", maxLength: 160, nullable: false),
                    TemplateRef = table.Column<string>(type: "TEXT", nullable: true),
                    Prompt = table.Column<string>(type: "TEXT", nullable: false),
                    InputsJson = table.Column<string>(type: "TEXT", nullable: false),
                    Access = table.Column<string>(type: "TEXT", nullable: false),
                    Revision = table.Column<long>(type: "INTEGER", nullable: false),
                    CreatedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    UpdatedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    UpdatedByName = table.Column<string>(type: "TEXT", nullable: false),
                    UpdatedVia = table.Column<string>(type: "TEXT", nullable: false),
                    DeletedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Playbooks", x => x.Id);
                    table.CheckConstraint("CK_Playbooks_Access", "\"Access\" IN ('Private', 'Link', 'Named')");
                    table.CheckConstraint("CK_Playbooks_Name_Length", "length(\"Name\") BETWEEN 1 AND 80");
                    table.CheckConstraint("CK_Playbooks_Prompt_Length", "length(\"Prompt\") BETWEEN 1 AND 50000");
                    table.CheckConstraint("CK_Playbooks_Purpose_Length", "length(\"Purpose\") BETWEEN 1 AND 160");
                    table.CheckConstraint("CK_Playbooks_ShortName_Length", "length(\"ShortName\") BETWEEN 2 AND 40");
                    table.CheckConstraint("CK_Playbooks_UpdatedVia", "\"UpdatedVia\" IN ('Web', 'Mcp')");
                    table.ForeignKey(
                        name: "FK_Playbooks_Users_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PlaybookViewers",
                columns: table => new
                {
                    PlaybookId = table.Column<string>(type: "TEXT", nullable: false),
                    Email = table.Column<string>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PlaybookViewers", x => new { x.PlaybookId, x.Email });
                    table.ForeignKey(
                        name: "FK_PlaybookViewers_Playbooks_PlaybookId",
                        column: x => x.PlaybookId,
                        principalTable: "Playbooks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Playbooks_OwnerId",
                table: "Playbooks",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_Playbooks_OwnerId_ShortName",
                table: "Playbooks",
                columns: new[] { "OwnerId", "ShortName" },
                unique: true,
                filter: "\"DeletedAt\" IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PlaybookViewers");

            migrationBuilder.DropTable(
                name: "Playbooks");
        }
    }
}
