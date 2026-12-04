using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// The OpenAI-compatible chat body llama-server takes (POST /v1/chat/completions). A message's Content is a string for
// HyMt2 and TranslateGemma. TranslateGemma's language codes travel in ChatTemplateKwargs (D24: a real llama-server
// ignores codes sent as typed content parts and defaults to en-GB); it is left out of the JSON when null, so a Hy-MT2
// body is unchanged. An OpenRouter call also names its Model and sends Provider (data_collection) and Reasoning only when
// the model's switches are on (SW-1261 D13), and asks for its JSON reply with ResponseFormat; each is left out of the JSON when null, so no llama-server body changes.
public sealed record ChatCompletionRequest(
    [property: JsonPropertyName("messages")] IReadOnlyList<ChatMessage> Messages,
    [property: JsonPropertyName("temperature")] double Temperature,
    [property: JsonPropertyName("max_tokens")] int MaxTokens,
    [property: JsonPropertyName("chat_template_kwargs"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] GemmaTemplateKwargs? ChatTemplateKwargs = null,
    [property: JsonPropertyName("model"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Model = null,
    [property: JsonPropertyName("provider"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] OpenRouterProvider? Provider = null,
    [property: JsonPropertyName("reasoning"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] OpenRouterReasoning? Reasoning = null,
    [property: JsonPropertyName("response_format"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Cleanup.CleanupResponseFormat? ResponseFormat = null);

public sealed record ChatMessage(
    [property: JsonPropertyName("role")] string Role,
    [property: JsonPropertyName("content")] object Content);

// TranslateGemma's chat template arguments: the source and target language codes.
public sealed record GemmaTemplateKwargs(
    [property: JsonPropertyName("source_lang_code")] string SourceLangCode,
    [property: JsonPropertyName("target_lang_code")] string TargetLangCode);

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
