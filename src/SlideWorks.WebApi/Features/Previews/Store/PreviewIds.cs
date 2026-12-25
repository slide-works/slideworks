using System.Security.Cryptography;

namespace SlideWorks.WebApi.Features.Previews.Store;

public static class PreviewIds
{
    private const string ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

    public static string NewPreview() => "pv_" + RandomNumberGenerator.GetString(ALPHABET, 10);

    // Blob keys are made here, never from anything a client sent.
    public static string NewSlidePictureKey(string previewId) => $"previews/{previewId}/slides/{RandomNumberGenerator.GetString(ALPHABET, 20)}";

    public static string NewFileKey(string previewId) => $"previews/{previewId}/files/{RandomNumberGenerator.GetString(ALPHABET, 20)}";
}
