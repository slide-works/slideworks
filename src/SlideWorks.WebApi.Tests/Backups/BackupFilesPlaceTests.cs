using Microsoft.Extensions.Configuration;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Tests.Backups;

// Where the files are is decided from the settings alone, so no host is needed.
[TestFixture]
public class BackupFilesPlaceTests
{
    private const string APP = "Host=db.example.test;Database=slideworks;Username=app";

    [TestCase(APP, "Host=db.example.test;Database=slideworks;Username=blobs")]
    [TestCase(APP, "Host=DB.Example.Test;Database=slideworks;Username=app")]
    [TestCase(APP, "Host=db.example.test;Port=5432;Database=slideworks;Username=app")]
    [TestCase("Host=db.example.test;Username=app", "Host=db.example.test;Database=app;Username=other")]
    public void Place_WhenFilesAreInTheSameDatabase_ShouldBeDatabase(string app, string files)
    {
        var place = PlaceOf(("SLIDEWORKS_DB_CONNECTION", app), ("SLIDEWORKS_BLOB_DB_CONNECTION", files));

        place.ShouldBe(BackupFilesPlace.Database);
    }

    [TestCase(APP, "Host=db.example.test;Database=files;Username=app")]
    [TestCase(APP, "Host=db.example.test;Database=SlideWorks;Username=app")]
    [TestCase(APP, "Host=files.example.test;Database=slideworks;Username=app")]
    [TestCase(APP, "Host=db.example.test;Port=5433;Database=slideworks;Username=app")]
    public void Place_WhenFilesAreInAnotherDatabase_ShouldBeArchive(string app, string files)
    {
        var place = PlaceOf(("SLIDEWORKS_DB_CONNECTION", app), ("SLIDEWORKS_BLOB_DB_CONNECTION", files));

        place.ShouldBe(BackupFilesPlace.Archive);
    }

    [Test]
    public void Place_WhenTheAppIsOnSqliteAndFilesInPostgres_ShouldBeArchive()
    {
        var place = PlaceOf(("SLIDEWORKS_BLOB_DB_CONNECTION", APP));

        place.ShouldBe(BackupFilesPlace.Archive);
    }

    [Test]
    public void Place_WhenFilesAreInAFolder_ShouldBeArchive()
    {
        var place = PlaceOf(("SLIDEWORKS_DB_CONNECTION", APP));

        place.ShouldBe(BackupFilesPlace.Archive);
    }

    [Test]
    public void Place_WhenFilesAreInS3_ShouldBeS3()
    {
        var place = PlaceOf(
            ("SLIDEWORKS_BLOB_S3_CONNECTION", "bucket=example-files;region=eu-west-1"), ("SLIDEWORKS_BLOB_DB_CONNECTION", APP));

        place.ShouldBe(BackupFilesPlace.S3);
    }

    private static BackupFilesPlace PlaceOf(params (string Key, string Value)[] settings)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(settings.ToDictionary(s => s.Key, s => (string?)s.Value))
            .Build();
        return new BackupFilesPlaceService(BlobStoreChoice.From(configuration, Path.GetTempPath()), configuration).Place;
    }
}
