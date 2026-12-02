using System.Net.Http.Json;
using System.Text.Json;
using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Models;

namespace SlideWorks.WebApi.Features.TranslationEngine.Cleanup;

// The real ICaptionCleaner: one chat call per final to a llama-server instruct model, which answers {"text": "..."}.
// Enabled only when Captions:Cleanup:Endpoint is set. A pool of Parallel slots limits calls in flight; LateMs on TimeProvider
// covers the slot wait and the call. It never logs the text.
[RegisterSingleton(For = typeof(ICaptionCleaner))]
public sealed class LlamaCaptionCleaner : ICaptionCleaner
{
    private const int MAX_TOKENS = 512;

    private readonly CleanupOptions _options;
    private readonly IHttpClientFactory _httpClients;
    private readonly TimeProvider _timeProvider;
    private readonly SemaphoreSlim _slots;

    public LlamaCaptionCleaner(CleanupSettings settings, IHttpClientFactory httpClients, TimeProvider timeProvider)
    {
        _options = settings.Options;
        _httpClients = httpClients;
        _timeProvider = timeProvider;
        _slots = new SemaphoreSlim(_options.Parallel, _options.Parallel);
    }

    public bool Enabled => !string.IsNullOrEmpty(_options.Endpoint);

    public async Task<CleanupResult> CleanAsync(CleanupRequest request, CancellationToken cancellationToken)
    {
        if (!Enabled)
        {
            return new CleanupResult(CleanupOutcome.Off, request.Text, null, 0);
        }
        var start = _timeProvider.GetTimestamp();
        using var budget = new CancellationTokenSource(TimeSpan.FromMilliseconds(_options.LateMs), _timeProvider);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, budget.Token);
        var outcome = await RunAsync(request, linked.Token, cancellationToken);
        var ms = (int)_timeProvider.GetElapsedTime(start).TotalMilliseconds;
        return outcome.Outcome switch
        {
            CleanupOutcome.Cleaned => new CleanupResult(CleanupOutcome.Cleaned, outcome.Cleaned!, _options.ModelId, ms),
            CleanupOutcome.Empty => new CleanupResult(CleanupOutcome.Empty, "", _options.ModelId, ms),
            var other => new CleanupResult(other, request.Text, _options.ModelId, ms),
        };
    }

    // A model that ignores response_format may wrap its JSON in one ``` fence, with or without a json tag.
    private static string WithoutFence(string content)
    {
        var trimmed = content.Trim();
        if (!trimmed.StartsWith("```", StringComparison.Ordinal) || !trimmed.EndsWith("```", StringComparison.Ordinal) || trimmed.Length < 6)
        {
            return trimmed;
        }
        var inner = trimmed[3..^3];
        if (inner.StartsWith("json", StringComparison.OrdinalIgnoreCase))
        {
            inner = inner[4..];
        }
        return inner.Trim();
    }

    private async Task<(CleanupOutcome Outcome, string? Cleaned)> RunAsync(CleanupRequest request, CancellationToken budgetToken, CancellationToken callerToken)
    {
        var acquired = false;
        try
        {
            await _slots.WaitAsync(budgetToken);
            acquired = true;
            var body = new CleanupChatRequest(
                [
                    new ChatMessage("system", CleanupPrompt.SYSTEM),
                    new ChatMessage("user", CleanupPrompt.User(request.Text, request.Lang, request.SlideLines, request.RecentFinals, request.Corrections)),
                ],
                0,
                MAX_TOKENS,
                CleanupResponseFormat.Cleaned);
            using var response = await _httpClients.CreateClient(TranslationHttp.CLIENT_NAME)
                .PostAsJsonAsync(new Uri($"{_options.Endpoint!.TrimEnd('/')}/v1/chat/completions"), body, budgetToken);
            if (!response.IsSuccessStatusCode)
            {
                return (CleanupOutcome.Failed, null);
            }
            var answer = await response.Content.ReadFromJsonAsync<ChatCompletionResponse>(budgetToken);
            var content = answer?.Choices?.FirstOrDefault()?.Message?.Content;
            if (string.IsNullOrWhiteSpace(content) || JsonSerializer.Deserialize<CleanedLine>(WithoutFence(content))?.Text is not { } text)
            {
                return (CleanupOutcome.Failed, null);
            }
            var cleaned = text.Trim();
            if (cleaned.Length == 0)
            {
                return (CleanupOutcome.Empty, null);
            }
            return string.Equals(cleaned, request.Text.Trim(), StringComparison.Ordinal)
                ? (CleanupOutcome.Unchanged, null)
                : (CleanupOutcome.Cleaned, cleaned);
        }
        catch (OperationCanceledException) when (!callerToken.IsCancellationRequested)
        {
            return (CleanupOutcome.TimedOut, null);
        }
        catch (Exception exception) when (exception is HttpRequestException or JsonException)
        {
            return (CleanupOutcome.Failed, null);
        }
        finally
        {
            if (acquired)
            {
                _slots.Release();
            }
        }
    }
}
