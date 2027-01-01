namespace SlideWorks.WebApi.Features.Backups;

public sealed record BackupS3View(
    string Region, string? EndpointUrl, string Bucket, string Prefix, bool ForcePathStyle, string? AccessKeyId, bool HasSecretKey);
