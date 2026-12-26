using System.Net;
using System.Net.Sockets;
using SlideWorks.LoadTest;

namespace SlideWorks.UnitTest.LoadTest;

// The parts of a run with a presenter's screens and actions: when a phone reads again, what a step and the screens report,
// the load host's counters, and the slow link.
[TestFixture]
public class PresenterRunTests
{
    private static readonly PhoneReads.Mark OPEN = new("r1", "open", false, null);

    // As questionAnswerSession.ts follow() and askStanding() do.
    [TestCase("open", false, null, true, PhoneReads.When.Never)]
    [TestCase("open", true, null, false, PhoneReads.When.AtOnce)]
    [TestCase("closed", false, null, false, PhoneReads.When.AtOnce)]
    [TestCase("open", false, 7, true, PhoneReads.When.AfterAWait)]
    [TestCase("open", false, 0, true, PhoneReads.When.AfterAWait)]
    public void After_WhenTheStateArrives_ShouldReadAsThePhoneDoes(string phase, bool roomSees, int? answer, bool answered, PhoneReads.When expected)
    {
        PhoneReads.After(OPEN, new PhoneReads.Mark("r1", phase, roomSees, answer), answered).ShouldBe(expected);
    }

    [Test]
    public void After_WhenTheRoundIsNew_ShouldReadAtOnce()
    {
        PhoneReads.After(OPEN, OPEN with { Round = "r2" }, answered: false).ShouldBe(PhoneReads.When.AtOnce);
    }

    [Test]
    public void After_WhenTheRealNumberIsShownToAGuestWhoDidNotAnswer_ShouldNotRead()
    {
        PhoneReads.After(OPEN, OPEN with { Answer = 7 }, answered: false).ShouldBe(PhoneReads.When.Never);
    }

    [Test]
    public void From_WhenAReadFailsAndOneNeverComes_ShouldCountThemApartAndTheMissingOneAtTheFullWait()
    {
        var step = StepResult.From("close", 5, 200, 40,
            [new PhoneRead(true, 5, 100, 140, 1000), new PhoneRead(true, 9, 200, 250, 3000), new PhoneRead(false, 5, 0, 0, 0), null],
            13_000, null);

        step.Expected.ShouldBe(4);
        step.Read.ShouldBe(2);
        step.Failed.ShouldBe(1);
        step.Missing.ShouldBe(1);
        step.ReadP95Ms.ShouldBe(13_000);
        step.ReadP50Ms.ShouldBe(200);
        step.DoneP95Ms.ShouldBe(250);
        step.BytesAverage.ShouldBe(2000);
        step.BytesMax.ShouldBe(3000);
    }

    [Test]
    public void From_WhenAScreenIsBehind_ShouldReportItsLagAndWhatItMissed()
    {
        // Ticks are milliseconds here. The answer window is the first second.
        ScreenResult.Message[] fast = [new(1, 100_000, 100), new(2, 100_000, 600), new(3, 100_000, 1500)];
        ScreenResult.Message[] slow = [new(1, 100_000, 900), new(2, 100_000, 2600)];

        var screens = ScreenResult.From([("screen 1", fast), ("slow screen", slow)], [(0, 1000)], 1000);

        screens[0].ShouldBe(new ScreenResult("screen 1", 3, 100_000, 100_000, 2, 200, 0, 0, 0));
        screens[1].ShouldBe(new ScreenResult("slow screen", 2, 100_000, 100_000, 1, 100, 2000, 2000, 1));
    }

    [Test]
    public void Between_WhenTheHostWroteLines_ShouldTakeTheDifferencesAroundTheAction()
    {
        const int mb = 1024 * 1024;
        string[] lines =
        [
            $"900 {100 * mb} 10 {1 * mb} 1 1.0 2.0;",
            $"1000 {200 * mb} 20 {2 * mb} 3 5.0 6.0;",
            $"1100 {900 * mb} 60 {50 * mb} 10 9.0 20.0;",
            $"1200 {300 * mb} 90 {70 * mb} 13 15.0 30.0;",
            "1300 1",
        ];

        HostCounters.Between(lines, 1000, 1150).ShouldBe(new HostCounters(10, 10, 24, 70, 68, 200, 900));
        HostCounters.Between(lines, 1000, 1250).ShouldBeNull();
    }

    [Test]
    public async Task RunAsync_WhenTheActionGetsNoResponseInTime_ShouldStillReportTheStep()
    {
        using var http = new HttpClient(new NeverAnswers()) { BaseAddress = new Uri("http://localhost:1"), Timeout = TimeSpan.FromMilliseconds(50) };
        var options = LoadOptions.Parse(["--code", "1", "--owner-cookie", "c", "--deck", "d", "--slide", "2", "--then", "close", "--settle", "0", "--results-timeout", "0.01"]);
        var state = new RunState(0);

        await new PresenterSteps(options, http, [], state).RunAsync(PresenterSteps.CLOSE, 1, CancellationToken.None);

        var step = state.Steps.ShouldHaveSingleItem();
        step.Status.ShouldBe(StepResult.NO_RESPONSE);
        step.Lines().ShouldContain("its 100 ms timer was late by at most");
        LoadReport.From(options, state).GateFailures.ShouldContain("close (round 1) answered 0");
    }

    [Test]
    public async Task SlowLink_WhenTheAppSendsFast_ShouldPassEveryByteNoFasterThanTheLink()
    {
        // 100 kB at 1,000 kbit/s is 0.8 s, less the tenth of a second a link may start ahead.
        var sent = new byte[100_000];
        new Random(1).NextBytes(sent);
        using var app = new TcpListener(IPAddress.Loopback, 0);
        app.Start();
        var serving = Task.Run(async () =>
        {
            using var connection = await app.AcceptTcpClientAsync();
            await connection.GetStream().WriteAsync(sent);
        });
        await using var link = new SlowLink(new Uri($"http://127.0.0.1:{((IPEndPoint)app.LocalEndpoint).Port}"), 1000);
        using var phone = new TcpClient();
        var started = System.Diagnostics.Stopwatch.GetTimestamp();
        await phone.ConnectAsync(link.Url.Host, link.Url.Port);
        using var received = new MemoryStream();

        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(20));

        await phone.GetStream().CopyToAsync(received, limit.Token);

        System.Diagnostics.Stopwatch.GetElapsedTime(started).TotalSeconds.ShouldBeGreaterThan(0.6);
        received.ToArray().ShouldBe(sent);
        await serving;
    }

    // An app that hasn't answered when the client's timeout runs out.
    private sealed class NeverAnswers : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            await Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken);
            throw new InvalidOperationException("The wait ended without a cancel.");
        }
    }
}
