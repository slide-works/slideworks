using System.Text.Json;
using System.Text.Json.Serialization;
using ModelContextProtocol.Protocol;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Templates;

namespace SlideWorks.WebApi.Infrastructure.Mcp;

// Every MCP tool runs its work through Run (K6). A result always goes back as JSON text. When that JSON is an object it also
// goes in structuredContent; any other kind (an array, a number, a string, null) goes as text only, because the MCP spec
// types structuredContent as an object and clients built on the TypeScript SDK refuse the whole result otherwise. So a
// tool that lists things returns a wrapper object, such as { decks: [...] }, to get structured content. A BadRequestException, NotFoundException, ConflictException, TooManyRequestsException,
// TemplateRefusedException, PlaybookRefusedException, PageRefusedException or DeckFileRefusedException goes back as a tool result with isError: true and the same message the
// API would give. RunWithText is Run for a tool whose text content is Markdown, with the same catches. Anything else is a bug, and the SDK reports it as one.
public static class McpToolErrors
{
    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false) },
    };

    public static Task<CallToolResult> Run<T>(Func<Task<T>> work)
        => Guard(async () => Json(await work()));

    // Like Run, for a tool that answers with pictures: the work builds the result, with WithImages, and says itself whether
    // it is an error.
    public static Task<CallToolResult> RunWithImages(Func<Task<CallToolResult>> work) => Guard(work);

    // Like Run, for a tool whose text content is Markdown for the agent to read: the work answers the text and the value, and
    // the structured content is the value's JSON object. Its refusals take the same shape as Run's.
    public static Task<CallToolResult> RunWithText<T>(Func<Task<(string Text, T Value)>> work)
        => Guard(async () =>
        {
            var (text, value) = await work();
            return WithText(text, value);
        });

    // The given Markdown as the text content, and the value's JSON object as the structured content.
    public static CallToolResult WithText<T>(string text, T value)
    {
        var json = JsonSerializer.SerializeToElement(value, JSON);
        return new CallToolResult
        {
            Content = [new TextContentBlock { Text = text }],
            StructuredContent = json.ValueKind == JsonValueKind.Object ? json : null,
        };
    }

    private static CallToolResult Json<T>(T value)
    {
        var json = JsonSerializer.SerializeToElement(value, JSON);
        return new CallToolResult
        {
            Content = [new TextContentBlock { Text = json.GetRawText() }],
            StructuredContent = json.ValueKind == JsonValueKind.Object ? json : null,
        };
    }

    private static async Task<CallToolResult> Guard(Func<Task<CallToolResult>> work)
    {
        // The SDK has bound the arguments by now; from here on a JsonException is a bug, not an argument error.
        McpArgumentCheck.ArgumentsBound();
        try
        {
            return await work();
        }
        catch (Exception error) when (error is BadRequestException or NotFoundException or ConflictException)
        {
            return Refusal(error.Message);
        }
        catch (TooManyRequestsException tooMany)
        {
            return Refusal(tooMany.Message);
        }
        catch (DeckFileRefusedException refused)
        {
            return Refusal(refused.Message);
        }
        catch (TemplateRefusedException refused)
        {
            return Refusal(refused.Path == null ? refused.Message : $"{refused.Path}: {refused.Message}");
        }
        catch (PageRefusedException refused)
        {
            return Refusal(refused.Field == null ? $"{refused.Code}: {refused.Message}" : $"{refused.Code} ({refused.Field}): {refused.Message}");
        }
        catch (PlaybookRefusedException refused)
        {
            return Refusal(refused.Field == null ? $"{refused.Code}: {refused.Message}" : $"{refused.Code} ({refused.Field}): {refused.Message}");
        }
    }

    // The JSON result, plus one image content block per PNG. The pictures stay out of the JSON.
    public static CallToolResult WithImages<T>(T value, IReadOnlyList<byte[]> images)
    {
        var json = JsonSerializer.SerializeToElement(value, JSON);
        var content = new List<ContentBlock> { new TextContentBlock { Text = json.GetRawText() } };
        foreach (var image in images)
        {
            content.Add(ImageContentBlock.FromBytes(image, "image/png"));
        }

        return new CallToolResult
        {
            Content = content,
            StructuredContent = json.ValueKind == JsonValueKind.Object ? json : null,
        };
    }

    // A tool result with isError: true and the message as its only text, the shape every refusal takes.
    public static CallToolResult Refusal(string message)
        => new()
        {
            IsError = true,
            Content = [new TextContentBlock { Text = message }],
        };
}
