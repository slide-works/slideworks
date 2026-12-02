namespace SlideWorks.Core.TranslationEngine;

// What one translation call came to (SW-943 K2). Callers word anything but Translated as "not translated".
public enum TranslationOutcome { Translated, NotSupported, TimedOut, Unreachable, NotConfigured }
