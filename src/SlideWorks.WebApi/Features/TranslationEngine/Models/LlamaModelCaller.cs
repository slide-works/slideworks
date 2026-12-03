using System.Net.Http.Json;
using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// The real IModelCaller (SW-943 K3): waits for a slot, has the model's adapter build the chat request and posts it to
// {Endpoint}/v1/chat/completions through the translation-models client. One TimeoutMs on TimeProvider covers the slot
// wait and the call. It never logs the text (D18).
[RegisterSingleton(For = typeof(IModelCaller))]
public sealed class LlamaModelCaller(
    TranslationModels models,
    IEnumerable<IPromptAdapter> adapters,
    ModelSlots slots,
    IHttpClientFactory httpClients,
    ITranslationMetrics metrics,
    TimeProvider timeProvider) : IModelCaller
{
    public async Task<ModelCallResult> CallAsync(string modelId, TranslationRequest request, CancellationToken cancellationToken)
    {
        var start = timeProvider.GetTimestamp();
        var result = await CallCoreAsync(modelId, request, start, cancellationToken);
        metrics.Record(new TranslationCallRecord(modelId, request.From, request.To, result.Outcome, request.Source, result.LatencyMs, result.TokensIn, result.TokensOut));
        return result;
    }

    public int BusySlots(string modelId) => slots.Busy(modelId);

    private async Task<ModelCallResult> CallCoreAsync(string modelId, TranslationRequest request, long start, CancellationToken cancellationToken)
    {
        if (models.Find(modelId) is not { } model)
        {
            return Refused(TranslationOutcome.NotConfigured);
        }
        if (!model.Languages.Contains(request.From, StringComparer.Ordinal) || !model.Languages.Contains(request.To, StringComparer.Ordinal))
        {
            return Refused(TranslationOutcome.NotSupported);
        }
        if (model.OpenRouter != null)
        {
            // TODO: the OpenRouter call path replaces this.
            return Refused(TranslationOutcome.Unreachable);
        }
        var built = adapters.First(adapter => adapter.Adapter == model.Adapter).Build(request);
        using var timeout = new CancellationTokenSource(TimeSpan.FromMilliseconds(model.TimeoutMs), timeProvider);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, timeout.Token);
        var slotWaitMs = 0;
        try
        {
            await slots.WaitAsync(modelId, linked.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return Finished(TranslationOutcome.TimedOut, null, 0, 0, false, ElapsedMs(start));
        }
        try
        {
            slotWaitMs = ElapsedMs(start);
            using var response = await httpClients.CreateClient(TranslationHttp.CLIENT_NAME)
                .PostAsJsonAsync(new Uri($"{model.Endpoint.TrimEnd('/')}/v1/chat/completions"), built.Body, linked.Token);
            if (!response.IsSuccessStatusCode)
            {
                return Finished(TranslationOutcome.Unreachable, null, 0, 0, false, slotWaitMs);
            }
            var answer = await response.Content.ReadFromJsonAsync<ChatCompletionResponse>(linked.Token);
            var content = answer?.Choices?.FirstOrDefault()?.Message?.Content?.Trim();
            return string.IsNullOrEmpty(content)
                ? Finished(TranslationOutcome.Unreachable, null, 0, 0, false, slotWaitMs)
                : Finished(TranslationOutcome.Translated, content, answer?.Usage?.PromptTokens ?? 0, answer?.Usage?.CompletionTokens ?? 0, built.GlossarySent, slotWaitMs);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return Finished(TranslationOutcome.TimedOut, null, 0, 0, false, slotWaitMs);
        }
        catch (Exception exception) when (exception is HttpRequestException or System.Text.Json.JsonException)
        {
            return Finished(TranslationOutcome.Unreachable, null, 0, 0, false, slotWaitMs);
        }
        finally
        {
            slots.Release(modelId);
        }

        ModelCallResult Finished(TranslationOutcome outcome, string? text, int tokensIn, int tokensOut, bool glossarySent, int waited) =>
            new(outcome, text, ElapsedMs(start), tokensIn, tokensOut, glossarySent, waited);
    }

    private static ModelCallResult Refused(TranslationOutcome outcome) => new(outcome, null, 0, 0, 0, false, 0);

    private int ElapsedMs(long start) => (int)timeProvider.GetElapsedTime(start).TotalMilliseconds;
}
