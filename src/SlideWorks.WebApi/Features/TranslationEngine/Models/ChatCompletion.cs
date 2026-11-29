using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// The OpenAI-compatible chat body llama-server takes (POST /v1/chat/completions). A message's Content is a string for
// HyMt2 and a list of parts for TranslateGemma's template.
public sealed record ChatCompletionRequest(
    [property: JsonPropertyName("messages")] IReadOnlyList<ChatMessage> Messages,
    [property: JsonPropertyName("temperature")] double Temperature,
    [property: JsonPropertyName("max_tokens")] int MaxTokens);

public sealed record ChatMessage(
    [property: JsonPropertyName("role")] string Role,
    [property: JsonPropertyName("content")] object Content);

// One part of TranslateGemma's message content: the text with its source and target language codes.
public sealed record GemmaTextPart(
    [property: JsonPropertyName("type")] string Type,
    [property: JsonPropertyName("source_lang_code")] string SourceLangCode,
    [property: JsonPropertyName("target_lang_code")] string TargetLangCode,
    [property: JsonPropertyName("text")] string Text);

// What the adapter built: the body, and whether the glossary went in it (K2 GlossarySent).
public sealed record BuiltChat(ChatCompletionRequest Body, bool GlossarySent);

public sealed record ChatCompletionResponse(
    [property: JsonPropertyName("choices")] IReadOnlyList<ChatChoice>? Choices,
    [property: JsonPropertyName("usage")] ChatUsage? Usage);

public sealed record ChatChoice([property: JsonPropertyName("message")] ChatReply? Message);

public sealed record ChatReply([property: JsonPropertyName("content")] string? Content);

public sealed record ChatUsage(
    [property: JsonPropertyName("prompt_tokens")] int PromptTokens,
    [property: JsonPropertyName("completion_tokens")] int CompletionTokens);
