using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class Sw619QuickOpen : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "JoinedAtClose",
                table: "OpenRounds",
                type: "integer",
                nullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "SlideId",
                table: "OpenResponses",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<Guid>(
                name: "QuickPollId",
                table: "OpenResponses",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_OpenResponses_QuickPollId",
                table: "OpenResponses",
                column: "QuickPollId",
                unique: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_OpenResponses_Owner",
                table: "OpenResponses",
                sql: "(\"SlideId\" IS NULL) <> (\"QuickPollId\" IS NULL)");

            migrationBuilder.AddForeignKey(
                name: "FK_OpenResponses_QuickPolls_QuickPollId",
                table: "OpenResponses",
                column: "QuickPollId",
                principalTable: "QuickPolls",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        // Refused, and rolled back, once a quick word cloud or short text exists: its record has no slide to keep.
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_OpenResponses_QuickPolls_QuickPollId",
                table: "OpenResponses");

            migrationBuilder.DropIndex(
                name: "IX_OpenResponses_QuickPollId",
                table: "OpenResponses");

            migrationBuilder.DropCheckConstraint(
                name: "CK_OpenResponses_Owner",
                table: "OpenResponses");

            migrationBuilder.DropColumn(
                name: "JoinedAtClose",
                table: "OpenRounds");

            migrationBuilder.DropColumn(
                name: "QuickPollId",
                table: "OpenResponses");

            migrationBuilder.AlterColumn<Guid>(
                name: "SlideId",
                table: "OpenResponses",
                type: "uuid",
                nullable: false,
                defaultValue: Guid.Empty,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);
        }
    }
}
