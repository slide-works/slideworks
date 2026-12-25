using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Features.Render.Server;

// preview_deck with server previews on: draws the slides one at a time within the call's time. A slide that fails is named
// and the rest are still drawn; a busy queue, no browser or the end of the time stops the drawing.
[RegisterPerRequest]
public class ServerDeckPreviews(DeckPreviews previews, IServerDraws draws, TimeProvider time)
{
    private const string TOO_SLOW = "the slide took too long to draw";

    // A timeout with less than this left is the call's time running out, not the slide's own limit.
    private static readonly TimeSpan SPENT = TimeSpan.FromSeconds(1);

    public async Task<ServerPreviewDeckOutcome> PreviewAsync(string deckId, IReadOnlyList<int>? slides, string? language, CancellationToken ct)
    {
        var clock = new CallClock(time);
        var found = await previews.FindAsync(deckId, slides, language);
        // Ascending whatever order was asked for, so `slides`, the pictures and the instructions agree on which is which.
        var deck = found with { Numbers = [.. found.Numbers.Order()] };

        var images = new List<byte[]>(deck.Numbers.Count);
        var findings = new List<SlideFinding>(deck.StoredFindings);
        var drawn = new List<int>(deck.Numbers.Count);
        var failed = new List<(int Number, string Reason)>();
        var stop = DeckSlidesStop.None;
        foreach (var number in deck.Numbers)
        {
            var left = clock.Left();
            if (left <= TimeSpan.Zero)
            {
                stop = DeckSlidesStop.OutOfTime;
                break;
            }
            try
            {
                var rendered = await draws.RenderSlideAsync(deck.DeckId, number, deck.Language, left, ct);
                images.Add(rendered.Png);
                drawn.Add(number);
                findings.AddRange(rendered.Findings.Select(f => f with { Language = deck.MeasuredLanguage }));
            }
            catch (RenderingFailedException error)
            {
                failed.Add((number, error.Reason));
            }
            catch (TimeoutException) when (clock.Left() >= SPENT)
            {
                failed.Add((number, TOO_SLOW));
            }
            catch (TimeoutException)
            {
                stop = DeckSlidesStop.OutOfTime;
                break;
            }
            catch (DrawBusyException)
            {
                stop = DeckSlidesStop.Busy;
                break;
            }
            catch (RendererUnavailableException)
            {
                stop = DeckSlidesStop.Unavailable;
                break;
            }
        }

        var notDrawn = deck.Numbers.Except(drawn).Except(failed.Select(slide => slide.Number)).ToList();
        var instructions = ServerPreviewInstructions.From(deck, new DeckSlidesDrawn(drawn, failed, notDrawn, stop));
        return new ServerPreviewDeckOutcome(
            new ServerPreviewDeckResult(deck.Numbers, deck.PlayerUrl, deck.ShareCardUrl, instructions, images.Count, SlideFinding.Sorted(findings)),
            images);
    }
}
