namespace SlideWorks.WebApi.Features.TranslationEngine;

// Who asked for a translation (SW-943 K2, K6): a live sentence, or the admin page's Try it. Only Live calls count on the
// model cards. On the wire live and try.
public enum TranslationSource { Live, Try }
