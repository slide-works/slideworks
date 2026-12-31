using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class Sw619QuickPolls : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Polls_Kind_SlideId",
                table: "Polls");

            migrationBuilder.DropCheckConstraint(
                name: "CK_PollRounds_Kind_SlideId",
                table: "PollRounds");

            migrationBuilder.CreateTable(
                name: "QuickPolls",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    PollId = table.Column<Guid>(type: "uuid", nullable: true),
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    AskedOnSlideId = table.Column<Guid>(type: "uuid", nullable: false),
                    AskedOnNumber = table.Column<int>(type: "integer", nullable: false),
                    Preset = table.Column<string>(type: "text", nullable: false),
                    Layout = table.Column<string>(type: "text", nullable: false),
                    SlotsJson = table.Column<string>(type: "text", nullable: false),
                    Typed = table.Column<bool>(type: "boolean", nullable: false),
                    Small = table.Column<bool>(type: "boolean", nullable: false),
                    StartedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    DismissedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    SaveRequestedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    SaveQuestion = table.Column<string>(type: "text", nullable: true),
                    SavedSlideId = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QuickPolls", x => x.Id);
                    table.ForeignKey(
                        name: "FK_QuickPolls_AudienceSessions_SessionId",
                        column: x => x.SessionId,
                        principalTable: "AudienceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_QuickPolls_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_QuickPolls_Polls_PollId",
                        column: x => x.PollId,
                        principalTable: "Polls",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_QuickPolls_Slides_AskedOnSlideId",
                        column: x => x.AskedOnSlideId,
                        principalTable: "Slides",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_QuickPolls_Slides_SavedSlideId",
                        column: x => x.SavedSlideId,
                        principalTable: "Slides",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.AddCheckConstraint(
                name: "CK_Polls_Kind_SlideId",
                table: "Polls",
                sql: "(\"Kind\" = 'Slide' AND \"SlideId\" IS NOT NULL) OR (\"Kind\" IN ('Qa', 'Quick') AND \"SlideId\" IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PollRounds_Kind_SlideId",
                table: "PollRounds",
                sql: "(\"Kind\" IN ('Slide', 'Quiz') AND \"SlideId\" IS NOT NULL) OR (\"Kind\" IN ('Qa', 'Quick') AND \"SlideId\" IS NULL)");

            migrationBuilder.CreateIndex(
                name: "IX_QuickPolls_AskedOnSlideId",
                table: "QuickPolls",
                column: "AskedOnSlideId");

            migrationBuilder.CreateIndex(
                name: "IX_QuickPolls_DeckId",
                table: "QuickPolls",
                column: "DeckId");

            migrationBuilder.CreateIndex(
                name: "IX_QuickPolls_PollId",
                table: "QuickPolls",
                column: "PollId");

            migrationBuilder.CreateIndex(
                name: "IX_QuickPolls_SavedSlideId",
                table: "QuickPolls",
                column: "SavedSlideId");

            migrationBuilder.CreateIndex(
                name: "IX_QuickPolls_SessionId",
                table: "QuickPolls",
                column: "SessionId");

            migrationBuilder.CreateIndex(
                name: "IX_QuickPolls_SessionId_Current",
                table: "QuickPolls",
                column: "SessionId",
                unique: true,
                filter: "\"DismissedAt\" IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "QuickPolls");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Polls_Kind_SlideId",
                table: "Polls");

            migrationBuilder.DropCheckConstraint(
                name: "CK_PollRounds_Kind_SlideId",
                table: "PollRounds");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Polls_Kind_SlideId",
                table: "Polls",
                sql: "(\"Kind\" = 'Slide' AND \"SlideId\" IS NOT NULL) OR (\"Kind\" = 'Qa' AND \"SlideId\" IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PollRounds_Kind_SlideId",
                table: "PollRounds",
                sql: "(\"Kind\" IN ('Slide', 'Quiz') AND \"SlideId\" IS NOT NULL) OR (\"Kind\" = 'Qa' AND \"SlideId\" IS NULL)");
        }
    }
}
