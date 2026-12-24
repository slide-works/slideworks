using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class Sw1751QuestionAnswers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Shape",
                table: "PollRounds",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int[]>(
                name: "Values",
                table: "PollAnswers",
                type: "integer[]",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Shape",
                table: "PollRounds");

            migrationBuilder.DropColumn(
                name: "Values",
                table: "PollAnswers");
        }
    }
}
