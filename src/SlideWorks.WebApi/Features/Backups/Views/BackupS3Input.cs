using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Backups;

// A null SecretKey keeps the saved one, "" clears it; no AccessKeyId always clears it.
public sealed record BackupS3Input(
    string Region,
    string? EndpointUrl,
    string Bucket,
    string Prefix,
    [property: JsonRequired] bool ForcePathStyle,
    string? AccessKeyId,
    string? SecretKey)
{
    // Never prints the secret key.
    public override string ToString() => $"BackupS3Input {{ Region = {Region}, Bucket = {Bucket}, Prefix = {Prefix} }}";
}
