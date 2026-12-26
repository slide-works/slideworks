using SlideWorks.LoadTest;

namespace SlideWorks.UnitTest.LoadTest;

[TestFixture]
public class LoadReportTests
{
    [Test]
    public void From_WhenLanguagesWereUsed_ShouldReportGuestsPerLanguageAndTheSetLanguageP95()
    {
        var options = LoadOptions.Parse(["--code", "1", "--languages", "en,th,ja", "--no-results"]);
        var state = new RunState(0);
        foreach (var language in new[] { "en", "th", "ja", "en", "th" })
        {
            state.RecordJoined(language);
            state.RecordSetLanguage(language == "th" ? 40 : 10);
        }
        state.RecordWrite(5);

        var report = LoadReport.From(options, state);

        report.Languages.ShouldBe(new Dictionary<string, int> { ["en"] = 2, ["th"] = 2, ["ja"] = 1 });
        report.SetLanguageP95Ms.ShouldBe(40);
        report.Table().ShouldContain("languages    en 2, th 2, ja 1");
        report.Table().ShouldContain("SetLanguage ms p95 40");
        report.Json().ShouldContain("\"languages\":{\"en\":2,\"th\":2,\"ja\":1}");
        report.Json().ShouldContain("\"setLanguageP95Ms\":40");
    }

    [Test]
    public void From_WhenNoLanguages_ShouldLeaveTheGateAndTheTableAsBefore()
    {
        var options = LoadOptions.Parse(["--code", "1", "--no-results"]);
        var state = new RunState(0);
        state.RecordJoined();
        state.RecordWrite(5);

        var report = LoadReport.From(options, state);

        report.Languages.ShouldBeEmpty();
        report.SetLanguageP95Ms.ShouldBeNull();
        report.GatePassed.ShouldBeTrue();
        report.Table().ShouldNotContain("languages");
        report.Table().ShouldNotContain("SetLanguage");
        report.Json().ShouldContain("\"languages\":{}");
        report.Json().ShouldContain("\"setLanguageP95Ms\":null");
    }

    [Test]
    public void From_WhenNoScreensOrActions_ShouldNotNameThemInTheJson()
    {
        var state = new RunState(0);
        state.RecordWrite(5);

        var json = LoadReport.From(LoadOptions.Parse(["--code", "1", "--no-results"]), state).Json();

        json.ShouldContain("\"gateFailures\"");
        json.ShouldNotContain("\"steps\"");
        json.ShouldNotContain("\"screens\"");
    }

    [TestCase(200, 1999, true)]
    [TestCase(200, 2000, false)]
    [TestCase(409, 1, false)]
    public void From_WhenThePresenterActed_ShouldGateTheActionAndTheReadsAfterIt(int status, double readMs, bool passes)
    {
        var state = new RunState(0);
        state.RecordWrite(5);
        state.RecordStep(StepResult.From("close", 1, status, 30, [new PhoneRead(true, 10, readMs, readMs + 30, 900)], 13_000, null));

        var report = LoadReport.From(LoadOptions.Parse(["--code", "1", "--no-results"]), state);

        report.GatePassed.ShouldBe(passes);
        report.Table().ShouldContain("close (round 1)");
        report.Json().ShouldContain("\"steps\":[{\"action\":\"close\"");
    }
}
