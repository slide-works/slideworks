namespace SlideWorks.Core.TranslationEngine;

// The request shape a translation model expects (SW-943 K1): on the wire hyMt2 and translateGemma for llama-server models,
// and openRouter for a hosted model from the database (SW-1261). Server config can't declare OpenRouter.
public enum ModelAdapter { HyMt2, TranslateGemma, OpenRouter }
