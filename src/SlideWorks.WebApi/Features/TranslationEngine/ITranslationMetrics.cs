namespace SlideWorks.WebApi.Features.TranslationEngine;

// Where every translation call is counted (SW-943 K6). Record never throws: a failure inside it is logged and swallowed.
// It carries ids, the pair, counts and times, never the text (D18). LastHour is a model's last 60 minutes of Live calls
// (Try calls never count), in memory and per process.
public interface ITranslationMetrics
{
    void Record(TranslationCallRecord record);

    ModelWindow LastHour(string modelId);
}
