using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class Sw1882Quiz : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_PollRounds_PollId_SessionId_Number",
                table: "PollRounds");

            migrationBuilder.DropCheckConstraint(
                name: "CK_PollRounds_Kind_SlideId",
                table: "PollRounds");

            migrationBuilder.AddColumn<string>(
                name: "Quiz",
                table: "Polls",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Correct",
                table: "PollRounds",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "OpensAt",
                table: "PollRounds",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Question",
                table: "PollRounds",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "QuizRunId",
                table: "PollRounds",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ElapsedMs",
                table: "PollAnswers",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "QuizPlayers",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    GuestId = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    NameKey = table.Column<string>(type: "text", nullable: false),
                    Assigned = table.Column<bool>(type: "boolean", nullable: false),
                    FromQuestion = table.Column<int>(type: "integer", nullable: true),
                    Renamed = table.Column<bool>(type: "boolean", nullable: false),
                    RefusedKeys = table.Column<string[]>(type: "text[]", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QuizPlayers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_QuizPlayers_AudienceSessions_SessionId",
                        column: x => x.SessionId,
                        principalTable: "AudienceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "QuizRuns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SlideId = table.Column<Guid>(type: "uuid", nullable: false),
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<int>(type: "integer", nullable: false),
                    Step = table.Column<int>(type: "integer", nullable: false),
                    Scoring = table.Column<string>(type: "text", nullable: false),
                    Revision = table.Column<int>(type: "integer", nullable: false),
                    StartedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QuizRuns", x => x.Id);
                    table.CheckConstraint("CK_QuizRuns_Scoring", "\"Scoring\" IN ('Speed', 'Accuracy')");
                    table.ForeignKey(
                        name: "FK_QuizRuns_AudienceSessions_SessionId",
                        column: x => x.SessionId,
                        principalTable: "AudienceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_QuizRuns_Slides_SlideId",
                        column: x => x.SlideId,
                        principalTable: "Slides",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PollRounds_PollId_SessionId_Number",
                table: "PollRounds",
                columns: new[] { "PollId", "SessionId", "Number", "Kind" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PollRounds_QuizRunId",
                table: "PollRounds",
                column: "QuizRunId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PollRounds_Kind_SlideId",
                table: "PollRounds",
                sql: "(\"Kind\" IN ('Slide', 'Quiz') AND \"SlideId\" IS NOT NULL) OR (\"Kind\" = 'Qa' AND \"SlideId\" IS NULL)");

            migrationBuilder.CreateIndex(
                name: "IX_QuizPlayers_SessionId_GuestId",
                table: "QuizPlayers",
                columns: new[] { "SessionId", "GuestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_QuizPlayers_SessionId_NameKey",
                table: "QuizPlayers",
                columns: new[] { "SessionId", "NameKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_QuizRuns_SessionId",
                table: "QuizRuns",
                column: "SessionId");

            migrationBuilder.CreateIndex(
                name: "IX_QuizRuns_SlideId_SessionId_Number",
                table: "QuizRuns",
                columns: new[] { "SlideId", "SessionId", "Number" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_PollRounds_QuizRuns_QuizRunId",
                table: "PollRounds",
                column: "QuizRunId",
                principalTable: "QuizRuns",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PollRounds_QuizRuns_QuizRunId",
                table: "PollRounds");

            migrationBuilder.DropTable(
                name: "QuizPlayers");

            migrationBuilder.DropTable(
                name: "QuizRuns");

            migrationBuilder.DropIndex(
                name: "IX_PollRounds_PollId_SessionId_Number",
                table: "PollRounds");

            migrationBuilder.DropIndex(
                name: "IX_PollRounds_QuizRunId",
                table: "PollRounds");

            migrationBuilder.DropCheckConstraint(
                name: "CK_PollRounds_Kind_SlideId",
                table: "PollRounds");

            migrationBuilder.DropColumn(
                name: "Quiz",
                table: "Polls");

            migrationBuilder.DropColumn(
                name: "Correct",
                table: "PollRounds");

            migrationBuilder.DropColumn(
                name: "OpensAt",
                table: "PollRounds");

            migrationBuilder.DropColumn(
                name: "Question",
                table: "PollRounds");

            migrationBuilder.DropColumn(
                name: "QuizRunId",
                table: "PollRounds");

            migrationBuilder.DropColumn(
                name: "ElapsedMs",
                table: "PollAnswers");

            migrationBuilder.CreateIndex(
                name: "IX_PollRounds_PollId_SessionId_Number",
                table: "PollRounds",
                columns: new[] { "PollId", "SessionId", "Number" },
                unique: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_PollRounds_Kind_SlideId",
                table: "PollRounds",
                sql: "(\"Kind\" = 'Slide' AND \"SlideId\" IS NOT NULL) OR (\"Kind\" = 'Qa' AND \"SlideId\" IS NULL)");
        }
    }
}
