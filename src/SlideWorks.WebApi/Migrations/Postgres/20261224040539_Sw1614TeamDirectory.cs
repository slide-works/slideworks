using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class Sw1614TeamDirectory : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Playbooks_Visibility",
                table: "Playbooks");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Pages_Visibility",
                table: "Pages");

            migrationBuilder.RenameColumn(
                name: "DeckId",
                table: "ShareEmails",
                newName: "ItemId");

            migrationBuilder.AddColumn<bool>(
                name: "CreatedByDirectory",
                table: "Users",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "InactiveByDirectory",
                table: "Users",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "Kind",
                table: "ShareEmails",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Deck");

            migrationBuilder.AddColumn<bool>(
                name: "EveryoneCanEdit",
                table: "Playbooks",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "DirectoryGroups",
                columns: table => new
                {
                    Id = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ExternalId = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: false),
                    Name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    DeletedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DirectoryGroups", x => x.Id);
                    table.CheckConstraint("CK_DirectoryGroups_ExternalId_Length", "length(\"ExternalId\") BETWEEN 1 AND 256");
                    table.CheckConstraint("CK_DirectoryGroups_Name_Length", "length(\"Name\") BETWEEN 1 AND 200");
                });

            migrationBuilder.CreateTable(
                name: "DirectorySyncRuns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    StartedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    FinishedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    Result = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Scheduled = table.Column<bool>(type: "boolean", nullable: false),
                    GroupsAdded = table.Column<int>(type: "integer", nullable: false),
                    GroupsRenamed = table.Column<int>(type: "integer", nullable: false),
                    GroupsDeleted = table.Column<int>(type: "integer", nullable: false),
                    MembersAdded = table.Column<int>(type: "integer", nullable: false),
                    MembersRemoved = table.Column<int>(type: "integer", nullable: false),
                    Message = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DirectorySyncRuns", x => x.Id);
                    table.CheckConstraint("CK_DirectorySyncRuns_Message_Length", "\"Message\" IS NULL OR length(\"Message\") <= 500");
                    table.CheckConstraint("CK_DirectorySyncRuns_Result", "\"Result\" IN ('Running', 'Synced', 'Failed', 'Refused')");
                });

            migrationBuilder.CreateTable(
                name: "PagePersonGrants",
                columns: table => new
                {
                    PageId = table.Column<string>(type: "character varying(15)", nullable: false),
                    Email = table.Column<string>(type: "character varying(254)", maxLength: 254, nullable: false),
                    Access = table.Column<int>(type: "integer", nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    RemovedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PagePersonGrants", x => new { x.PageId, x.Email });
                    table.ForeignKey(
                        name: "FK_PagePersonGrants_Pages_PageId",
                        column: x => x.PageId,
                        principalTable: "Pages",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PlaybookPersonGrants",
                columns: table => new
                {
                    PlaybookId = table.Column<string>(type: "character varying(16)", nullable: false),
                    Email = table.Column<string>(type: "character varying(254)", maxLength: 254, nullable: false),
                    Access = table.Column<int>(type: "integer", nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    RemovedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PlaybookPersonGrants", x => new { x.PlaybookId, x.Email });
                    table.ForeignKey(
                        name: "FK_PlaybookPersonGrants_Playbooks_PlaybookId",
                        column: x => x.PlaybookId,
                        principalTable: "Playbooks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DeckGroupGrants",
                columns: table => new
                {
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    GroupId = table.Column<string>(type: "character varying(16)", nullable: false),
                    Access = table.Column<int>(type: "integer", nullable: false),
                    MembersWhenShared = table.Column<int>(type: "integer", nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    RemovedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckGroupGrants", x => new { x.DeckId, x.GroupId });
                    table.ForeignKey(
                        name: "FK_DeckGroupGrants_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DeckGroupGrants_DirectoryGroups_GroupId",
                        column: x => x.GroupId,
                        principalTable: "DirectoryGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DirectoryGroupMembers",
                columns: table => new
                {
                    GroupId = table.Column<string>(type: "character varying(16)", nullable: false),
                    Email = table.Column<string>(type: "character varying(254)", maxLength: 254, nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    RemovedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DirectoryGroupMembers", x => new { x.GroupId, x.Email });
                    table.ForeignKey(
                        name: "FK_DirectoryGroupMembers_DirectoryGroups_GroupId",
                        column: x => x.GroupId,
                        principalTable: "DirectoryGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PageGroupGrants",
                columns: table => new
                {
                    PageId = table.Column<string>(type: "character varying(15)", nullable: false),
                    GroupId = table.Column<string>(type: "character varying(16)", nullable: false),
                    Access = table.Column<int>(type: "integer", nullable: false),
                    MembersWhenShared = table.Column<int>(type: "integer", nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    RemovedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PageGroupGrants", x => new { x.PageId, x.GroupId });
                    table.ForeignKey(
                        name: "FK_PageGroupGrants_DirectoryGroups_GroupId",
                        column: x => x.GroupId,
                        principalTable: "DirectoryGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PageGroupGrants_Pages_PageId",
                        column: x => x.PageId,
                        principalTable: "Pages",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PlaybookGroupGrants",
                columns: table => new
                {
                    PlaybookId = table.Column<string>(type: "character varying(16)", nullable: false),
                    GroupId = table.Column<string>(type: "character varying(16)", nullable: false),
                    Access = table.Column<int>(type: "integer", nullable: false),
                    MembersWhenShared = table.Column<int>(type: "integer", nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    RemovedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PlaybookGroupGrants", x => new { x.PlaybookId, x.GroupId });
                    table.ForeignKey(
                        name: "FK_PlaybookGroupGrants_DirectoryGroups_GroupId",
                        column: x => x.GroupId,
                        principalTable: "DirectoryGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PlaybookGroupGrants_Playbooks_PlaybookId",
                        column: x => x.PlaybookId,
                        principalTable: "Playbooks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.AddCheckConstraint(
                name: "CK_Playbooks_Visibility",
                table: "Playbooks",
                sql: "\"Visibility\" IN ('Private', 'Public', 'Named')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Pages_Visibility",
                table: "Pages",
                sql: "\"Visibility\" IN ('Private', 'Public', 'Named')");

            migrationBuilder.CreateIndex(
                name: "IX_DeckGroupGrants_GroupId",
                table: "DeckGroupGrants",
                column: "GroupId");

            migrationBuilder.CreateIndex(
                name: "IX_DirectoryGroupMembers_Email",
                table: "DirectoryGroupMembers",
                column: "Email");

            migrationBuilder.CreateIndex(
                name: "IX_DirectoryGroups_ExternalId",
                table: "DirectoryGroups",
                column: "ExternalId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PageGroupGrants_GroupId",
                table: "PageGroupGrants",
                column: "GroupId");

            migrationBuilder.CreateIndex(
                name: "IX_PagePersonGrants_Email",
                table: "PagePersonGrants",
                column: "Email");

            migrationBuilder.CreateIndex(
                name: "IX_PlaybookGroupGrants_GroupId",
                table: "PlaybookGroupGrants",
                column: "GroupId");

            migrationBuilder.CreateIndex(
                name: "IX_PlaybookPersonGrants_Email",
                table: "PlaybookPersonGrants",
                column: "Email");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DeckGroupGrants");

            migrationBuilder.DropTable(
                name: "DirectoryGroupMembers");

            migrationBuilder.DropTable(
                name: "DirectorySyncRuns");

            migrationBuilder.DropTable(
                name: "PageGroupGrants");

            migrationBuilder.DropTable(
                name: "PagePersonGrants");

            migrationBuilder.DropTable(
                name: "PlaybookGroupGrants");

            migrationBuilder.DropTable(
                name: "PlaybookPersonGrants");

            migrationBuilder.DropTable(
                name: "DirectoryGroups");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Playbooks_Visibility",
                table: "Playbooks");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Pages_Visibility",
                table: "Pages");

            migrationBuilder.DropColumn(
                name: "CreatedByDirectory",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "InactiveByDirectory",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "Kind",
                table: "ShareEmails");

            migrationBuilder.DropColumn(
                name: "EveryoneCanEdit",
                table: "Playbooks");

            migrationBuilder.RenameColumn(
                name: "ItemId",
                table: "ShareEmails",
                newName: "DeckId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Playbooks_Visibility",
                table: "Playbooks",
                sql: "\"Visibility\" IN ('Private', 'Public')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Pages_Visibility",
                table: "Pages",
                sql: "\"Visibility\" IN ('Private', 'Public')");
        }
    }
}
