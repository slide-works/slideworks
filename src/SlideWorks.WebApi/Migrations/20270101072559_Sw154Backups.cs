using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class Sw154Backups : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BackupRuns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    Trigger = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                    State = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                    ScheduledFor = table.Column<long>(type: "INTEGER", nullable: true),
                    StartedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    FinishedAt = table.Column<long>(type: "INTEGER", nullable: true),
                    RequestedBy = table.Column<string>(type: "TEXT", nullable: true),
                    PassphraseGeneration = table.Column<int>(type: "INTEGER", nullable: false),
                    DatabaseObjectKey = table.Column<string>(type: "TEXT", nullable: true),
                    DatabaseBytes = table.Column<long>(type: "INTEGER", nullable: true),
                    FilesCopied = table.Column<int>(type: "INTEGER", nullable: true),
                    FilesBytes = table.Column<long>(type: "INTEGER", nullable: true),
                    FilesMissing = table.Column<int>(type: "INTEGER", nullable: true),
                    Error = table.Column<string>(type: "TEXT", nullable: true),
                    PrunedAt = table.Column<long>(type: "INTEGER", nullable: true),
                    Host = table.Column<string>(type: "TEXT", nullable: false),
                    DestinationId = table.Column<string>(type: "TEXT", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BackupRuns", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BackupSettings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false),
                    Enabled = table.Column<bool>(type: "INTEGER", nullable: false),
                    Provider = table.Column<string>(type: "TEXT", nullable: false),
                    S3Region = table.Column<string>(type: "TEXT", nullable: true),
                    S3EndpointUrl = table.Column<string>(type: "TEXT", nullable: true),
                    S3Bucket = table.Column<string>(type: "TEXT", nullable: true),
                    S3Prefix = table.Column<string>(type: "TEXT", nullable: true),
                    S3ForcePathStyle = table.Column<bool>(type: "INTEGER", nullable: true),
                    S3AccessKeyId = table.Column<string>(type: "TEXT", nullable: true),
                    S3SecretKey = table.Column<string>(type: "TEXT", nullable: true),
                    FolderPath = table.Column<string>(type: "TEXT", nullable: true),
                    Cron = table.Column<string>(type: "TEXT", nullable: false),
                    KeepCount = table.Column<int>(type: "INTEGER", nullable: false),
                    Passphrase = table.Column<string>(type: "TEXT", nullable: false),
                    PassphraseGeneration = table.Column<int>(type: "INTEGER", nullable: false),
                    PassphraseSetAt = table.Column<long>(type: "INTEGER", nullable: false),
                    UpdatedAt = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BackupSettings", x => x.Id);
                    table.CheckConstraint("CK_BackupSettings_Id", "\"Id\" = 1");
                });

            migrationBuilder.CreateIndex(
                name: "IX_BackupRuns_OneQueued",
                table: "BackupRuns",
                column: "State",
                unique: true,
                filter: "\"State\" = 'Queued'");

            migrationBuilder.CreateIndex(
                name: "IX_BackupRuns_OneRunning",
                table: "BackupRuns",
                column: "State",
                unique: true,
                filter: "\"State\" = 'Running'");

            migrationBuilder.CreateIndex(
                name: "IX_BackupRuns_ScheduledFor",
                table: "BackupRuns",
                column: "ScheduledFor",
                unique: true,
                filter: "\"ScheduledFor\" IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BackupRuns");

            migrationBuilder.DropTable(
                name: "BackupSettings");
        }
    }
}
