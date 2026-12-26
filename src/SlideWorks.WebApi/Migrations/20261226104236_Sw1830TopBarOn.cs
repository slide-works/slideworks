using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SlideWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class Sw1830TopBarOn : Migration
    {
        // SW-1830 D1: "none" was copied into uploaded templates while every slide drew the bar, so it is turned on in every
        // stored version, published ones included. ManifestJson.Write stores `"topBar": "none"`; only that text changes, in
        // a row whose JSON parses and holds it under chrome. json_extract throws on broken JSON, hence the CASE.
        public const string TurnTopBarOnSql = """
            UPDATE "TemplateVersions"
            SET "ManifestJson" = replace(replace("ManifestJson", '"topBar": "none"', '"topBar": "accent"'), '"topBar":"none"', '"topBar":"accent"')
            WHERE CASE WHEN json_valid("ManifestJson") THEN json_extract("ManifestJson", '$.chrome.topBar') END = 'none';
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
