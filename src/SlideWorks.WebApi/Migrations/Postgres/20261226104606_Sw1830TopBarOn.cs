using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class Sw1830TopBarOn : Migration
    {
        // The SQLite migration's change (SW-1830 D1). The column is text and a ::jsonb cast fails on broken JSON, so rows
        // are read one at a time and a row that doesn't cast is left alone. The text itself is edited, not the jsonb, which
        // would reorder the manifest's fields.
        public const string TurnTopBarOnSql = """
            DO $$
            DECLARE
                candidate record;
            BEGIN
                FOR candidate IN SELECT "TemplateId", "Version", "ManifestJson" FROM "TemplateVersions" LOOP
                    BEGIN
                        IF candidate."ManifestJson"::jsonb #>> '{chrome,topBar}' = 'none' THEN
                            UPDATE "TemplateVersions"
                            SET "ManifestJson" = regexp_replace("ManifestJson", '("topBar"\s*:\s*)"none"', '\1"accent"')
                            WHERE "TemplateId" = candidate."TemplateId" AND "Version" = candidate."Version";
                        END IF;
                    EXCEPTION WHEN data_exception THEN
                        NULL;
                    END;
                END LOOP;
            END
            $$;
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql(TurnTopBarOnSql);

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Nothing to undo: a "none" turned on can't be told apart from one that already said "accent".
        }
    }
}
