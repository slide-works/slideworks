using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.TranslationEngine.Models;

namespace SlideWorks.WebApi.Features.TranslationEngine.Cleanup;

// The chat body for the cleanup model: like the translation body, plus a json_schema response format so the model answers
// {"text": "..."} only.
public sealed record CleanupChatRequest(
    [property: JsonPropertyName("messages")] IReadOnlyList<ChatMessage> Messages,
    [property: JsonPropertyName("temperature")] double Temperature,
    [property: JsonPropertyName("max_tokens")] int MaxTokens,
    [property: JsonPropertyName("response_format")] CleanupResponseFormat ResponseFormat);

public sealed record CleanupResponseFormat(
    [property: JsonPropertyName("type")] string Type,
    [property: JsonPropertyName("json_schema")] CleanupJsonSchema JsonSchema)
{
    public static CleanupResponseFormat Cleaned { get; } = new("json_schema", new CleanupJsonSchema(
        "cleaned",
        new CleanupSchema("object", new Dictionary<string, CleanupSchemaType> { ["text"] = new("string") }, ["text"])));

    // The hosted translation reply, {"translation": "..."} (OpenRouterAdapter). OpenRouter ignores it for a model that
    // doesn't support structured output, and HostedReply still checks the reply.
    public static CleanupResponseFormat Translated { get; } = new("json_schema", new CleanupJsonSchema(
        "translated",
        new CleanupSchema("object", new Dictionary<string, CleanupSchemaType> { ["translation"] = new("string") }, ["translation"])));
}

public sealed record CleanupJsonSchema(
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("schema")] CleanupSchema Schema);

public sealed record CleanupSchema(
    [property: JsonPropertyName("type")] string Type,
    [property: JsonPropertyName("properties")] IReadOnlyDictionary<string, CleanupSchemaType> Properties,
    [property: JsonPropertyName("required")] IReadOnlyList<string> Required);

public sealed record CleanupSchemaType([property: JsonPropertyName("type")] string Type);

// What the model puts in the message content.
public sealed record CleanedLine([property: JsonPropertyName("text")] string? Text);
