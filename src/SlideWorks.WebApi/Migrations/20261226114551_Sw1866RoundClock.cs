using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class Sw1866RoundClock : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "LimitSeconds",
                table: "Polls",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ClosesAt",
                table: "PollRounds",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "LimitMs",
                table: "PollRounds",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ClosesAt",
                table: "OpenRounds",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "LimitMs",
                table: "OpenRounds",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_OpenRounds_ClosesAt",
                table: "OpenRounds",
                column: "ClosesAt",
                filter: "\"ClosedAt\" IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_OpenRounds_ClosesAt",
                table: "OpenRounds");

            migrationBuilder.DropColumn(
                name: "LimitSeconds",
                table: "Polls");

            migrationBuilder.DropColumn(
                name: "ClosesAt",
                table: "PollRounds");

            migrationBuilder.DropColumn(
                name: "LimitMs",
                table: "PollRounds");

            migrationBuilder.DropColumn(
                name: "ClosesAt",
                table: "OpenRounds");

            migrationBuilder.DropColumn(
                name: "LimitMs",
                table: "OpenRounds");
        }
    }
}
