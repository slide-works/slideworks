using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class PinLayout
{
    public static LayoutDefinition Definition { get; } = new("pin", "Pin on image slide: each person drops one pin on a picture on their phone while the deck is live. Use it when the answer is a place, such as the part of a screen or a diagram that causes the most trouble. Upload the picture with upload_image first. Settings (when results show, when it opens, a time limit in seconds) go on add_slide's poll object, or later with update_poll. They are never slots.", LayoutSurface.Light,
    [
        Req("question", new TextSlot(120)),
        Req("image", new ImageSlot(), "The picture people put their pin on. To draw one, take the size of image_guide's slot `image`"),
    ]);
}
