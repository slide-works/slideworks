using System.Text.Json;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue;

public class DrawWorkTests
{
    private static readonly (DrawWork Work, string Kind, DrawLane Lane)[] EVERY_KIND =
    [
        (new DeckSlideWork("deck", 3, "th"), "deckSlide", DrawLane.Preview),
        (new DeckSlideWork("deck", 3, null), "deckSlide", DrawLane.Preview),
        (new PageSlideWork("pv_1", 2, 4), "pageSlide", DrawLane.Preview),
        (new PictureWork(Guid.NewGuid(), "{\"kind\":\"line\"}", "tpl_1", 2, "{}", ["a.png", "b.png"]), "picture", DrawLane.Preview),
        (new PictureWork(Guid.NewGuid(), "{}", null, null, "{}", []), "picture", DrawLane.Preview),
        (new LayoutWork("tpl_1", "{\"draft\":{},\"review\":{}}"), "layout", DrawLane.Preview),
        (new CardWork("deck"), "card", DrawLane.Other),
        (new CardWork(null), "card", DrawLane.Other),
        (new PdfWork("deck"), "pdf", DrawLane.Other),
        (new FontWork("draws/font"), "font", DrawLane.Other),
    ];

    [Test]
    public void Json_WhenRoundTripped_ShouldKeepEveryKind()
    {
        var kinds = typeof(DrawWork).Assembly.GetTypes().Where(t => t.IsSubclassOf(typeof(DrawWork))).ToList();
        EVERY_KIND.Select(c => c.Work.GetType()).Distinct().ShouldBe(kinds, ignoreOrder: true);

        foreach (var (work, kind, lane) in EVERY_KIND)
        {
            var json = JsonSerializer.Serialize(work);
            var back = JsonSerializer.Deserialize<DrawWork>(json).ShouldNotBeNull();

            JsonDocument.Parse(json).RootElement.GetProperty("kind").GetString().ShouldBe(kind);
            back.GetType().ShouldBe(work.GetType());
            JsonSerializer.Serialize(back).ShouldBe(json);
            back.Lane.ShouldBe(lane);
        }
    }
}
