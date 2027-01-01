using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations.Postgres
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
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Trigger = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    State = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ScheduledFor = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    StartedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    FinishedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    RequestedBy = table.Column<string>(type: "text", nullable: true),
                    PassphraseGeneration = table.Column<int>(type: "integer", nullable: false),
                    DatabaseObjectKey = table.Column<string>(type: "text", nullable: true),
                    DatabaseBytes = table.Column<long>(type: "bigint", nullable: true),
                    FilesCopied = table.Column<int>(type: "integer", nullable: true),
                    FilesBytes = table.Column<long>(type: "bigint", nullable: true),
                    FilesMissing = table.Column<int>(type: "integer", nullable: true),
                    Error = table.Column<string>(type: "text", nullable: true),
                    PrunedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    Host = table.Column<string>(type: "text", nullable: false),
                    DestinationId = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BackupRuns", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BackupSettings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false),
                    Enabled = table.Column<bool>(type: "boolean", nullable: false),
                    Provider = table.Column<string>(type: "text", nullable: false),
                    S3Region = table.Column<string>(type: "text", nullable: true),
                    S3EndpointUrl = table.Column<string>(type: "text", nullable: true),
                    S3Bucket = table.Column<string>(type: "text", nullable: true),
                    S3Prefix = table.Column<string>(type: "text", nullable: true),
                    S3ForcePathStyle = table.Column<bool>(type: "boolean", nullable: true),
                    S3AccessKeyId = table.Column<string>(type: "text", nullable: true),
                    S3SecretKey = table.Column<string>(type: "text", nullable: true),
                    FolderPath = table.Column<string>(type: "text", nullable: true),
                    Cron = table.Column<string>(type: "text", nullable: false),
                    KeepCount = table.Column<int>(type: "integer", nullable: false),
                    Passphrase = table.Column<string>(type: "text", nullable: false),
                    PassphraseGeneration = table.Column<int>(type: "integer", nullable: false),
                    PassphraseSetAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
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
