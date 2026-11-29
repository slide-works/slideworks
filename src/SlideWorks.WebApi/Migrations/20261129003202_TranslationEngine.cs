using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class TranslationEngine : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "TranslationEngineSettings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false),
                    DefaultModelId = table.Column<string>(type: "TEXT", nullable: false),
                    ChangedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    ChangedByUserId = table.Column<Guid>(type: "TEXT", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TranslationEngineSettings", x => x.Id);
                    table.CheckConstraint("CK_TranslationEngineSettings_Single", "\"Id\" = 1");
                    table.ForeignKey(
                        name: "FK_TranslationEngineSettings_Users_ChangedByUserId",
                        column: x => x.ChangedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TranslationPairOverrides",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    LangA = table.Column<string>(type: "TEXT", nullable: false),
                    LangB = table.Column<string>(type: "TEXT", nullable: false),
                    ModelId = table.Column<string>(type: "TEXT", nullable: false),
                    CreatedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    ChangedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    ChangedByUserId = table.Column<Guid>(type: "TEXT", nullable: true),
                    RemovedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TranslationPairOverrides", x => x.Id);
                    table.CheckConstraint("CK_TranslationPairOverrides_Pair_Order", "\"LangA\" < \"LangB\"");
                    table.ForeignKey(
                        name: "FK_TranslationPairOverrides_Users_ChangedByUserId",
                        column: x => x.ChangedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_TranslationEngineSettings_ChangedByUserId",
                table: "TranslationEngineSettings",
                column: "ChangedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_TranslationPairOverrides_ChangedByUserId",
                table: "TranslationPairOverrides",
                column: "ChangedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_TranslationPairOverrides_Pair_Live",
                table: "TranslationPairOverrides",
                columns: new[] { "LangA", "LangB" },
                unique: true,
                filter: "\"RemovedAt\" IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "TranslationEngineSettings");

            migrationBuilder.DropTable(
                name: "TranslationPairOverrides");
        }
    }
}
