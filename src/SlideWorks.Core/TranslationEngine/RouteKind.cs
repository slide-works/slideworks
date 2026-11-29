namespace SlideWorks.Core.TranslationEngine;

// How a language pair reached its model (SW-943 K4): a pair override, the default, the default because the
// override's model is down, no model, or a model the caller named (Try it).
public enum RouteKind { Override, Default, FallbackToDefault, None, Forced }
