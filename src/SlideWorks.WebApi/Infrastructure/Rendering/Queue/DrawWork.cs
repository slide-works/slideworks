using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// One drawing, as a row of the queue stores it: JSON with a "kind". The set is closed.
[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(DeckSlideWork), "deckSlide")]
[JsonDerivedType(typeof(PageSlideWork), "pageSlide")]
[JsonDerivedType(typeof(PictureWork), "picture")]
[JsonDerivedType(typeof(LayoutWork), "layout")]
[JsonDerivedType(typeof(CardWork), "card")]
[JsonDerivedType(typeof(PdfWork), "pdf")]
[JsonDerivedType(typeof(FontWork), "font")]
public abstract record DrawWork([property: JsonIgnore] DrawLane Lane);
