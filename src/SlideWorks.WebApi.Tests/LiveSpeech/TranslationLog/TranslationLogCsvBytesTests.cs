using System.Text;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.LiveSpeech.TranslationLog;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.LiveSpeech.TranslationLog;

// Every byte of the log's CSV, for each thing its quoting does: the writer is shared with other downloads.
[TestFixture]
public class TranslationLogCsvBytesTests
{
    [Test]
    public void Write_WhenCellsNeedCare_ShouldGiveTheseBytes()
    {
        var talk = new TranslationLogTalkView("run", "deck", "title", "started", ["ja"],
        [
            new TranslationLogLine(1, "00:00", 2, "en", "=a,b", "say \"hi\"", "two\r\nlines", CleanupOutcome.Cleaned,
                [new TranslationLogDelivery("ja", "\tไทย", TranslationOutcome.Translated, "\rm", -1, 0)]),
            new TranslationLogLine(2, "@1", 3, "+en", "-x", "", null, null, []),
        ]);

        var bytes = TranslationLogCsv.Write(talk);

        bytes.ShouldBe([0xEF, 0xBB, 0xBF, .. Encoding.UTF8.GetBytes(
            "seq,at,slide,heard_lang,heard,cleaned,revised,cleanup_outcome,ja,ja_outcome,ja_model,ja_ms\r\n"
            + "1,00:00,2,en,\"'=a,b\",\"say \"\"hi\"\"\",\"two\r\nlines\",cleaned,'\tไทย,translated,\"'\rm\",'-1\r\n"
            + "2,'@1,3,'+en,'-x,,,,,,,\r\n")]);
    }
}
