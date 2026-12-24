using System.Globalization;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.Captions;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Tests.LiveState;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// The translating caption pipeline (SW-884 L2, L9) on its own, against fakes at its seams: the translator, the roster, the
// context builder, the records and the event bus. Seqs start at 40, as a run restarted on the phone does.
[TestFixture]
[CancelAfter(20000)]
public class CaptionPipelineTests
{
    private const string DECK = "deck-1";

    // The bound of DeckCaptionQueue (internal MAX_PENDING) on waiting plus in-flight work.
    private const int MaxWork = 50;

    private readonly Guid _run = Guid.NewGuid();
    private CaptionSink _sink = null!;
    private FakeReadingRoster _roster = null!;
    private GatedTranslator _translator = null!;
    private RecordingCaptionRecords _records = null!;
    private RecordingCaptionContext _context = null!;
    private FakeCaptionCleaner _cleaner = null!;
    private FakeDeckCorrections _corrections = null!;
    private FakeScreenCaptions _screen = null!;
    private FakeCaptionDebug _debug = null!;
    private RecordingCaptionHistory _history = null!;
    private FakeTimeProvider _clock = null!;
    private CaptionsRig _rig = null!;
    private SignallingCaptionsDeckGate _gate = null!;
    private CaptionsRoom _room = null!;
    private CollectedLogger<TranslatingCaptionPipeline> _log = null!;
    private TranslatingCaptionPipeline _pipeline = null!;
    private IServiceProvider _services = null!;

    [SetUp]
    public async Task CreatePipelineAsync()
    {
        _sink = new CaptionSink();
        _roster = new FakeReadingRoster();
        _translator = new GatedTranslator();
        _records = new RecordingCaptionRecords();
        _context = new RecordingCaptionContext();
        _cleaner = new FakeCaptionCleaner { Enabled = false };
        _corrections = new FakeDeckCorrections();
        _screen = new FakeScreenCaptions();
        _debug = new FakeCaptionDebug();
        _history = new RecordingCaptionHistory();
        _clock = new FakeTimeProvider();
        _rig = new CaptionsRig(_clock);
        _room = _rig.Room;
        _gate = new SignallingCaptionsDeckGate(_rig.Gate);
        _log = new CollectedLogger<TranslatingCaptionPipeline>();
        _services = Provider(new ServiceCollection());
        _pipeline = NewPipeline(PartialTranslationSettings.DEFAULT_INTERVAL_MS);
        await GoAsync(CaptionsRunState.Live, _run);
    }

    [TearDown]
    public void DisposePipeline()
    {
        _pipeline.Dispose();
        _rig.Dispose();
        (_services as IDisposable)?.Dispose();
    }

    [Test]
    public async Task Accept_WhenFinalAndGuestsReadThai_ShouldSendThaiTranslation()
    {
        _roster.Set(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);

        var thai = _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "th"));
        thai.Text.ShouldBe("Slice the action first. [th]");
        thai.Lang.ShouldBe("th");
        thai.From.ShouldBe("en");
        thai.Translated.ShouldBeTrue();
        thai.Seq.ShouldBe(40);
        _translator.Requests.Items.ShouldAllBe(request => request.Source == TranslationSource.Live && request.From == "en" && request.To == "th");
    }

    [Test]
    public async Task Accept_WhenCaptionDebugOff_ShouldSendTheTranslationWithNoSource()
    {
        _roster.Set(DECK, "th");
        _screen.Language = "th";

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);

        _sink.Lines.Items.ShouldAllBe(line => line.Source == null);
    }

    [Test]
    public async Task Accept_WhenCaptionDebugOn_ShouldSendEachTranslationItsSourceAndTheHeardLinesNone()
    {
        _debug.On = true;
        _roster.Set(DECK, "th");
        _screen.Language = "th";

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);

        var thai = _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "th"));
        var watch = _sink.Lines.Items.Single(line => line.Group == DeckHub.AudienceWatchGroupName(DECK));
        (thai.Text, thai.Source).ShouldBe(("Slice the action first. [th]", "Slice the action first."));
        (watch.Text, watch.Source).ShouldBe(("Slice the action first. [th]", "Slice the action first."));
        _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "en")).Source.ShouldBeNull();
    }

    [Test]
    public async Task Accept_WhenCaptionDebugOnAndTranslationFails_ShouldSendTheHeardLineWithNoSource()
    {
        _debug.On = true;
        _roster.Set(DECK, "th");
        _translator.Fail("th", TranslationOutcome.Unreachable);

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);

        var thai = _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "th"));
        (thai.Translated, thai.Source).ShouldBe((false, (string?)null));
    }

    [Test]
    public async Task Accept_WhenCaptionDebugOnAndPartialTranslated_ShouldSendTheTranslatedPartialItsSource()
    {
        _debug.On = true;
        _roster.Set(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice the"));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);

        var thai = _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "th"));
        (thai.Kind, thai.Text, thai.Source).ShouldBe((CaptionKind.Partial, "Slice the [th]", "Slice the"));
    }

    [Test]
    public async Task Accept_WhenFinal_ShouldSendHeardToWatchGroupAndHeardGroup()
    {
        _roster.Set(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);

        var heard = _sink.Lines.Items.Where(line => line.Group != AudienceSlideGroups.Name(DECK, "th")).ToList();
        heard.Select(line => line.Group).ShouldBe([DeckHub.AudienceWatchGroupName(DECK), AudienceSlideGroups.Name(DECK, "en")], ignoreOrder: true);
        heard.ShouldAllBe(line => line.Lang == "en" && line.Translated && line.Text == "Slice the action first.");
    }

    [TestCase(TranslationOutcome.Unreachable)]
    [TestCase(TranslationOutcome.NotConfigured)]
    [TestCase(TranslationOutcome.NotSupported)]
    public async Task Accept_WhenTranslatorReturnsNonTranslatedOutcome_ShouldSendHeardLineMarkedNotTranslated(TranslationOutcome outcome)
    {
        _roster.Set(DECK, "th");
        _translator.Fail("th", outcome);

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);
        await _records.Deliveries.WhenAsync(rows => rows.Any(row => row.Lang == "th"));

        var thai = _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "th"));
        thai.Text.ShouldBe("Slice the action first.");
        thai.Lang.ShouldBe("th");
        thai.Translated.ShouldBeFalse();
        _records.Deliveries.Items.Single(row => row.Lang == "th").Outcome.ShouldBe(outcome);
    }

    [Test]
    public async Task Pipeline_WhenFinalDelivered_ShouldPassDeliveryText()
    {
        _roster.Set(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _records.Deliveries.WhenAsync(rows => rows.Any(row => row.Lang == "th"));

        var thai = _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "th"));
        _records.Deliveries.Items.Single(row => row.Lang == "th").Text.ShouldBe(thai.Text);
    }

    [Test]
    public async Task Accept_WhenScreenShowsThaiAndNoGuestReadsIt_ShouldSendTheWatchGroupItsOwnTranslation()
    {
        _screen.Language = "th";

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);

        var watch = _sink.Lines.Items.Single(line => line.Group == DeckHub.AudienceWatchGroupName(DECK));
        (watch.Lang, watch.From, watch.Text, watch.Translated).ShouldBe(("th", "en", "Slice the action first. [th]", true));
        _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "en")).Text.ShouldBe("Slice the action first.");
        _translator.Requests.Items.ShouldHaveSingleItem().To.ShouldBe("th");
    }

    [Test]
    public async Task Accept_WhenScreenShowsThaiAndGuestsReadThai_ShouldTranslateOnceForBoth()
    {
        _screen.Language = "th";
        _roster.Set(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);
        await _records.Deliveries.WhenAsync(rows => rows.Count == 2);

        var watch = _sink.Lines.Items.Single(line => line.Group == DeckHub.AudienceWatchGroupName(DECK));
        var thai = _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "th"));
        (watch.Lang, watch.Text).ShouldBe(("th", thai.Text));
        _translator.Requests.Items.ShouldHaveSingleItem();
        _records.Deliveries.Items.Select(row => row.Lang).ShouldBe(["en", "th"], ignoreOrder: true);
    }

    [Test]
    public async Task Accept_WhenScreenShowsTheHeardLanguage_ShouldSendHeardToWatchGroup()
    {
        _screen.Language = "en";

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);

        _sink.Lines.Items.ShouldAllBe(line => line.Lang == "en" && line.Text == "Slice the action first.");
        _translator.Requests.Items.ShouldBeEmpty();
    }

    [Test]
    public async Task Accept_WhenScreenLanguageCannotBeRead_ShouldSendHeardToWatchGroupAndLogError()
    {
        _screen.Language = "th";
        _screen.Throws = true;

        await AcceptAsync(Segment(40, CaptionKind.Final, "Secret words."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);

        _sink.Lines.Items.Single(line => line.Group == DeckHub.AudienceWatchGroupName(DECK)).Text.ShouldBe("Secret words.");
        _translator.Requests.Items.ShouldBeEmpty();
        _log.Messages.Items.ShouldContain(message => message.Contains("Screen captions language") && !message.Contains("Secret"));
    }

    [Test]
    public async Task Accept_WhenTranslatorTimesOut_ShouldSendHeardLineMarkedNotTranslated()
    {
        _roster.Set(DECK, "th");
        _translator.Fail("th", TranslationOutcome.TimedOut);

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);
        await _records.Deliveries.WhenAsync(rows => rows.Any(row => row.Lang == "th"));

        var thai = _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "th"));
        thai.Text.ShouldBe("Slice the action first.");
        thai.Translated.ShouldBeFalse();
        _records.Deliveries.Items.Single(row => row.Lang == "th").Outcome.ShouldBe(TranslationOutcome.TimedOut);
    }

    [Test]
    public async Task Accept_WhenGuestsReadOtherLanguageOnly_ShouldStillRecordHeardGroupDelivery()
    {
        _roster.Set(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _records.Deliveries.WhenAsync(rows => rows.Count == 2);

        var heard = _records.Deliveries.Items.Single(row => row.Lang == "en");
        heard.Outcome.ShouldBe(TranslationOutcome.Translated);
        heard.ModelId.ShouldBeNull();
        heard.TranslateMs.ShouldBe(0);
    }

    [Test]
    public async Task Accept_WhenLineNotStored_ShouldSendCaptionsAndRecordNoDelivery()
    {
        _roster.Set(DECK, "th");
        _records.FailLines = true;

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);

        _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "th")).Lang.ShouldBe("th");
        _records.Deliveries.Items.ShouldBeEmpty();
    }

    [Test]
    public async Task Accept_WhenRosterFails_ShouldSendHeardToWatchAndHeardGroupsOnlyAndLogError()
    {
        _roster.Set(DECK, "th");
        _roster.Throw();

        await AcceptAsync(Segment(40, CaptionKind.Final, "Secret words."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);
        await _records.Deliveries.WhenAsync(rows => rows.Count == 1);

        _sink.Lines.Items.Select(line => line.Group).ShouldBe([DeckHub.AudienceWatchGroupName(DECK), AudienceSlideGroups.Name(DECK, "en")], ignoreOrder: true);
        _sink.Lines.Items.ShouldAllBe(line => line.Translated && line.Text == "Secret words.");
        _translator.Requests.Items.ShouldBeEmpty();
        _records.Deliveries.Items.Single().Lang.ShouldBe("en");
        _log.Messages.Items.ShouldContain(message => message.Contains(DECK) && !message.Contains("Secret"));
    }

    [Test]
    public async Task Accept_WhenMoreThanFiftyFinalsWait_ShouldKeepTheNewestFortyNineBesideTheOneInFlightAndLogTheDrop()
    {
        _roster.Hold();
        await AcceptAsync(Segment(1, CaptionKind.Final, "In flight."));
        await _roster.Calls.WhenAsync(calls => calls.Count == 1);

        for (var seq = 2; seq <= 61; seq++)
        {
            await AcceptAsync(Segment(seq, CaptionKind.Final, $"Line {seq}."));
        }

        _pipeline.FootprintOf(DECK)!.Value.Pending.ShouldBe(49);
        _log.Messages.Items.ShouldContain(message => message.Contains("dropped") && message.Contains(DECK));
        _roster.Release();
        var heard = AudienceSlideGroups.Name(DECK, "en");
        await _sink.Lines.WhenAsync(lines => lines.Any(line => line.Group == heard && line.Seq == 61));
        var seqs = _sink.Lines.Items.Where(line => line.Group == heard).Select(line => line.Seq).ToList();
        seqs.ShouldBe([1L, .. Enumerable.Range(13, 49).Select(seq => (long)seq)]);
    }

    [Test]
    public async Task Accept_WhenQueueOverCapWithPartials_ShouldDropPartialsAndKeepTheFinal()
    {
        _roster.Hold();
        await AcceptAsync(Segment(1, CaptionKind.Final, "In flight."));
        await _roster.Calls.WhenAsync(calls => calls.Count == 1);
        await AcceptAsync(Segment(2, CaptionKind.Final, "Kept."));

        for (var seq = 3; seq < 103; seq++)
        {
            await AcceptAsync(Segment(seq, CaptionKind.Partial, "Then"));
        }

        _pipeline.FootprintOf(DECK)!.Value.Pending.ShouldBe(49);
        _roster.Release();
        var heard = AudienceSlideGroups.Name(DECK, "en");
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Group == heard && line.Kind == CaptionKind.Partial) == 48);

        _sink.Lines.Items.ShouldContain(line => line.Group == heard && line.Seq == 2 && line.Kind == CaptionKind.Final);
    }

    // A final is stored in the history and sent under the deck's captions gate, so a guest joining on any pod reads its catch-up
    // between the two or after them, never in the gap. With the gate held the pipeline waits at it: nothing is stored until it is free.
    [Test]
    public async Task Accept_WhenTheDecksGateIsHeld_ShouldStoreAndSendTheFinalOnlyAfterItIsFree()
    {
        var held = await _rig.Gate.LockAsync(DECK);
        var requested = _gate.NextLockRequestedAsync(DECK);
        await AcceptAsync(Segment(40, CaptionKind.Final, "Gated."));
        await requested.BoundedAsync();
        _history.Lines.Items.ShouldBeEmpty();

        await held.DisposeAsync();

        await _history.Lines.WhenAsync(lines => lines.Count == 1);
        await _sink.Lines.WhenAsync(lines => lines.Any(line => line.Group == AudienceSlideGroups.Name(DECK, "en")));
    }

    [Test]
    public async Task Accept_WhenRoomGoesOff_ShouldDropTheDecksQueueAtOnce()
    {
        _roster.Set(DECK, "th");
        _translator.Hold("th");
        await AcceptAsync(Segment(40, CaptionKind.Final, "Held."));
        await _translator.WhenCalled("th", 1);
        _pipeline.FootprintOf(DECK)!.Value.ShouldNotBe((0, 0, 0));

        await _room.SetAsync(DECK, CaptionsRoomState.Off);

        _pipeline.FootprintOf(DECK).ShouldBeNull();
        _translator.ReleaseCall("th", 0);
    }

    [Test]
    public async Task Accept_WhenRunChanges_ShouldClearTheDecksRecentTextAndTailsAtOnce()
    {
        _roster.Set(DECK, "th");
        _translator.Hold("th");
        await AcceptAsync(Segment(40, CaptionKind.Final, "Held."));
        await _translator.WhenCalled("th", 1);
        _pipeline.FootprintOf(DECK)!.Value.Recent.ShouldBe(1);

        await GoAsync(CaptionsRunState.Live, Guid.NewGuid());

        var footprint = _pipeline.FootprintOf(DECK)!.Value;
        footprint.Recent.ShouldBe(0);
        footprint.Tails.ShouldBe(0);
        _translator.ReleaseCall("th", 0);
    }

    [Test]
    public async Task Accept_WhenTranslatorThrows_ShouldSendHeardLineMarkedNotTranslated()
    {
        _roster.Set(DECK, "th", "ja");
        _translator.Throw("th");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 4);

        var thai = _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "th"));
        thai.Text.ShouldBe("Slice the action first.");
        thai.Translated.ShouldBeFalse();
        _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "ja")).Translated.ShouldBeTrue();
    }

    [Test]
    public async Task Accept_WhenPartialAndPartialTranslationOff_ShouldReachOnlyTheWatchGroupAndHeardLanguageGroupAsHeard()
    {
        UsePipeline(intervalMs: 0);
        _roster.Set(DECK, "th");
        _screen.Language = "th";

        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice the"));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);

        _sink.Lines.Items.Select(line => line.Group).ShouldBe([DeckHub.AudienceWatchGroupName(DECK), AudienceSlideGroups.Name(DECK, "en")], ignoreOrder: true);
        _sink.Lines.Items.ShouldAllBe(line => line.Kind == CaptionKind.Partial && line.Lang == "en" && line.Text == "Slice the" && line.Translated);
        _translator.Requests.Items.ShouldBeEmpty();
        _records.Lines.Items.ShouldBeEmpty();
        _history.Lines.Items.ShouldBeEmpty();
    }

    [Test]
    public async Task Accept_WhenPartialAndGuestsReadThai_ShouldSendTheThaiGroupTheTranslatedPartial()
    {
        _roster.Set(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice the"));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);

        var thai = _sink.Lines.Items.Single(line => line.Group == AudienceSlideGroups.Name(DECK, "th"));
        (thai.Seq, thai.Kind, thai.Lang, thai.From, thai.Text, thai.Translated, thai.Revision).ShouldBe((40L, CaptionKind.Partial, "th", "en", "Slice the [th]", true, 0));
        _sink.Lines.Items.Where(line => line.Group != AudienceSlideGroups.Name(DECK, "th")).ShouldAllBe(line => line.Text == "Slice the" && line.Lang == "en");
        _translator.Requests.Items.ShouldHaveSingleItem().Source.ShouldBe(TranslationSource.Live);
        _records.Lines.Items.ShouldBeEmpty();
        _records.Deliveries.Items.ShouldBeEmpty();
        _history.Lines.Items.ShouldBeEmpty();
    }

    [Test]
    public async Task Accept_WhenPartialsComeWithinTheInterval_ShouldTranslateOnlyTheFirstAndTheNewestAfterIt()
    {
        _roster.Set(DECK, "th");
        var thai = AudienceSlideGroups.Name(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice"));
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Group == thai) == 1);
        _clock.Advance(TimeSpan.FromMilliseconds(PartialTranslationSettings.DEFAULT_INTERVAL_MS - 1));
        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice the"));
        // Taken in (the heard group has it) before the clock moves: the throttle reads the clock when a partial is taken in.
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Text == "Slice the") == 2);
        _clock.Advance(TimeSpan.FromMilliseconds(1));
        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice the action"));
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Group == thai) == 2);

        _sink.Lines.Items.Where(line => line.Group == thai).Select(line => line.Text).ShouldBe(["Slice [th]", "Slice the action [th]"]);
        _sink.Lines.Items.Where(line => line.Group == AudienceSlideGroups.Name(DECK, "en")).Select(line => line.Text).ShouldBe(["Slice", "Slice the", "Slice the action"]);
    }

    [Test]
    public async Task Accept_WhenPartialTranslationStillInFlight_ShouldNotStartAnotherEvenAfterTheInterval()
    {
        _roster.Set(DECK, "th");
        _translator.Hold("th");
        var thai = AudienceSlideGroups.Name(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice"));
        await _translator.WhenCalled("th", 1);
        _clock.Advance(TimeSpan.FromMilliseconds(PartialTranslationSettings.DEFAULT_INTERVAL_MS));
        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice the"));
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Text == "Slice the") == 2);
        _translator.ReleaseCall("th", 0);
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Group == thai) == 1);
        _clock.Advance(TimeSpan.FromMilliseconds(PartialTranslationSettings.DEFAULT_INTERVAL_MS));
        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice the action"));
        await _translator.WhenCalled("th", 2);
        _translator.ReleaseCall("th", 1);
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Group == thai) == 2);

        _sink.Lines.Items.Where(line => line.Group == thai).Select(line => line.Text).ShouldBe(["Slice [th]", "Slice the action [th]"]);
        _translator.Requests.Items.Select(request => request.Text).ShouldBe(["Slice", "Slice the action"]);
    }

    [Test]
    public async Task Accept_WhenPartialTranslationFails_ShouldSendThatGroupNothingForThePartial()
    {
        _roster.Set(DECK, "th", "ja");
        _translator.Fail("th", TranslationOutcome.Unreachable);
        var thai = AudienceSlideGroups.Name(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice the"));
        // The Japanese line goes only once both translations have ended and the throttle is free.
        await _sink.Lines.WhenAsync(lines => lines.Any(line => line.Group == AudienceSlideGroups.Name(DECK, "ja")));
        _translator.Recover("th");
        _clock.Advance(TimeSpan.FromMilliseconds(PartialTranslationSettings.DEFAULT_INTERVAL_MS));
        await AcceptAsync(Segment(41, CaptionKind.Partial, "Then"));
        await _sink.Lines.WhenAsync(lines => lines.Any(line => line.Group == thai));

        // A Thai partial for 40 would be ahead of 41 on the Thai group's chain.
        _sink.Lines.Items.Where(line => line.Group == thai).Select(line => (line.Seq, line.Text)).ShouldBe([(41L, "Then [th]")]);
    }

    [Test]
    public async Task Accept_WhenPartialTranslationEndsAfterItsFinal_ShouldDropTheTranslatedPartial()
    {
        _roster.Set(DECK, "th");
        _translator.Hold("th");
        var thai = AudienceSlideGroups.Name(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice the"));
        await _translator.WhenCalled("th", 1);
        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _translator.WhenCalled("th", 2);
        _translator.ReleaseCall("th", 0);
        _translator.ReleaseCall("th", 1);
        await _sink.Lines.WhenAsync(lines => lines.Any(line => line.Group == thai));

        _sink.Lines.Items.Single(line => line.Group == thai).Kind.ShouldBe(CaptionKind.Final);
    }

    [Test]
    public async Task Accept_WhenPartialAndScreenShowsThai_ShouldSendTheWatchGroupTheThaiPartialOnly()
    {
        _screen.Language = "th";
        var watch = DeckHub.AudienceWatchGroupName(DECK);

        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice"));
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Group == watch) == 1);
        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice the"));
        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Group == watch) == 2);

        _sink.Lines.Items.Where(line => line.Group == watch).Select(line => (line.Kind, line.Lang, line.Text)).ShouldBe([
            (CaptionKind.Partial, "th", "Slice [th]"),
            (CaptionKind.Final, "th", "Slice the action first. [th]"),
        ]);
    }

    [Test]
    public async Task Accept_WhenPartialArrivesAfterItsFinal_ShouldDropIt()
    {
        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);

        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice the"));
        await AcceptAsync(Segment(41, CaptionKind.Partial, "Then"));
        await _sink.Lines.WhenAsync(lines => lines.Count == 4);

        var heardGroup = _sink.Lines.Items.Where(line => line.Group == AudienceSlideGroups.Name(DECK, "en")).ToList();
        heardGroup.Select(line => (line.Seq, line.Kind)).ShouldBe([(40L, CaptionKind.Final), (41L, CaptionKind.Partial)]);
        var watchGroup = _sink.Lines.Items.Where(line => line.Group == DeckHub.AudienceWatchGroupName(DECK)).ToList();
        watchGroup.Select(line => (line.Seq, line.Kind)).ShouldBe([(40L, CaptionKind.Final), (41L, CaptionKind.Partial)]);
    }

    [Test]
    public async Task Accept_WhenOneLanguageHeld_ShouldKeepSeqOrderPerGroup()
    {
        _roster.Set(DECK, "th", "ja");
        _translator.Hold("th");
        var thai = AudienceSlideGroups.Name(DECK, "th");
        var japanese = AudienceSlideGroups.Name(DECK, "ja");

        await AcceptAsync(Segment(40, CaptionKind.Final, "First."));
        await AcceptAsync(Segment(41, CaptionKind.Final, "Second."));
        await _translator.WhenCalled("th", 2);
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Group == japanese) == 2);

        _sink.Lines.Items.Where(line => line.Group == japanese).Select(line => line.Seq).ShouldBe([40L, 41]);
        _sink.Lines.Items.ShouldNotContain(line => line.Group == thai);

        _translator.ReleaseCall("th", 1);
        _sink.Lines.Items.ShouldNotContain(line => line.Group == thai);
        _translator.ReleaseCall("th", 0);
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Group == thai) == 2);

        _sink.Lines.Items.Where(line => line.Group == thai).Select(line => line.Seq).ShouldBe([40L, 41]);
    }

    [Test]
    public async Task Accept_WhenFinal_ShouldRecordOneDeliveryPerLanguageGroup()
    {
        _roster.Set(DECK, "en", "th", "ja");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _records.Deliveries.WhenAsync(rows => rows.Count == 3);

        _records.Lines.Items.Count.ShouldBe(1);
        var rows = _records.Deliveries.Items;
        rows.Select(row => row.Lang).ShouldBe(["en", "th", "ja"], ignoreOrder: true);
        rows.ShouldAllBe(row => row.LineId == _records.Lines.Items[0].LineId && row.Outcome == TranslationOutcome.Translated);
        var heard = rows.Single(row => row.Lang == "en");
        heard.ModelId.ShouldBeNull();
        heard.TranslateMs.ShouldBe(0);
        rows.Single(row => row.Lang == "th").ModelId.ShouldBe("test-model");
    }

    [Test]
    public async Task Accept_WhenRoomPausedWhileFinalQueued_ShouldSendNothingToThatGroup()
    {
        _roster.Set(DECK, "th");
        _translator.Hold("th");
        var thai = AudienceSlideGroups.Name(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Held."));
        await _translator.WhenCalled("th", 1);
        await GoAsync(CaptionsRunState.Paused, _run);
        _translator.ReleaseCall("th", 0);
        await _log.Messages.WhenAsync(messages => messages.Any(message => message.Contains("was not sent")));
        await GoAsync(CaptionsRunState.Live, _run);
        await AcceptAsync(Segment(41, CaptionKind.Final, "After."));
        await _translator.WhenCalled("th", 2);
        _translator.ReleaseCall("th", 1);
        await _sink.Lines.WhenAsync(lines => lines.Any(line => line.Group == thai));

        _sink.Lines.Items.Where(line => line.Group == thai).Select(line => line.Seq).ShouldBe([41L]);
    }

    [Test]
    public async Task Accept_WhenRoomOffWhileFinalQueued_ShouldSendNothingFromTheOldRun()
    {
        _roster.Set(DECK, "th");
        _translator.Hold("th");
        var thai = AudienceSlideGroups.Name(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Held."));
        await _translator.WhenCalled("th", 1);
        await _room.SetAsync(DECK, CaptionsRoomState.Off);
        _translator.ReleaseCall("th", 0);
        var nextRun = Guid.NewGuid();
        await GoAsync(CaptionsRunState.Live, nextRun);
        await AcceptAsync(Segment(5, CaptionKind.Final, "New run."));
        await _translator.WhenCalled("th", 2);
        _translator.ReleaseCall("th", 1);
        await _sink.Lines.WhenAsync(lines => lines.Any(line => line.Group == thai));

        _sink.Lines.Items.Where(line => line.Group == thai).Select(line => line.Seq).ShouldBe([5L]);
    }

    [Test]
    public async Task Accept_WhenReadingChangesBetweenFinals_ShouldTranslateEachFinalForItsLanguages()
    {
        _roster.Set(DECK, "th");
        await AcceptAsync(Segment(40, CaptionKind.Final, "First."));
        await _sink.Lines.WhenAsync(lines => lines.Any(line => line.Group == AudienceSlideGroups.Name(DECK, "th")));

        _roster.Set(DECK, "ja");
        await AcceptAsync(Segment(41, CaptionKind.Final, "Second."));
        await _sink.Lines.WhenAsync(lines => lines.Any(line => line.Group == AudienceSlideGroups.Name(DECK, "ja")));

        _sink.Lines.Items.Where(line => line.Group == AudienceSlideGroups.Name(DECK, "th")).Select(line => line.Seq).ShouldBe([40L]);
        _sink.Lines.Items.Where(line => line.Group == AudienceSlideGroups.Name(DECK, "ja")).Select(line => line.Seq).ShouldBe([41L]);
        _translator.Requests.Items.Select(request => (request.To, request.Text)).ShouldBe([("th", "First."), ("ja", "Second.")]);
    }

    [Test]
    public async Task Accept_WhenFourFinals_ShouldGiveTheContextTheLastThreeFinalsOfTheRun()
    {
        _roster.Set(DECK, "th");

        for (var seq = 40; seq < 44; seq++)
        {
            await AcceptAsync(Segment(seq, CaptionKind.Final, $"Line {seq}."));
        }
        await _context.Calls.WhenAsync(calls => calls.Count == 4);

        var recents = _context.Calls.Items.Select(call => call.Recent).ToList();
        recents[0].ShouldBeEmpty();
        recents[1].ShouldBe(["Line 40."]);
        recents[3].ShouldBe(["Line 40.", "Line 41.", "Line 42."]);
    }

    [Test]
    public async Task Accept_WhenTranslatorHeldAndManyFinalsArrive_ShouldKeepPendingAndInFlightWorkBounded()
    {
        _roster.Set(DECK, "th");
        _translator.Hold("th");

        for (var seq = 1; seq <= 300; seq++)
        {
            await AcceptAsync(Segment(seq, CaptionKind.Final, $"Line {seq}."));
        }
        await _log.Messages.WhenAsync(messages => messages.Any(message => message.Contains("dropped")));
        while (_pipeline.FootprintOf(DECK)!.Value.Pending > 0 || _pipeline.InFlightOf(DECK) != _translator.Requests.Items.Count)
        {
            await Task.Yield();
        }

        var footprint = _pipeline.FootprintOf(DECK)!.Value;
        (footprint.Pending + _pipeline.InFlightOf(DECK)!.Value).ShouldBeLessThanOrEqualTo(MaxWork);
        _translator.Requests.Items.Count.ShouldBeLessThanOrEqualTo(MaxWork);
        _log.Messages.Items.ShouldContain(message => message.Contains("dropped") && message.Contains(DECK) && !message.Contains("Line "));
    }

    [Test]
    public async Task Accept_WhenRunChangesWhileReadingLanguagesHeld_ShouldSendNothingOfTheOldFinal()
    {
        _roster.Set(DECK, "th");
        _roster.Hold();
        await AcceptAsync(Segment(40, CaptionKind.Final, "Old run."));
        await _roster.Calls.WhenAsync(calls => calls.Count == 1);

        var nextRun = Guid.NewGuid();
        await GoAsync(CaptionsRunState.Live, nextRun);
        _roster.Release();
        await AcceptAsync(Segment(5, CaptionKind.Final, "New run."));
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Seq == 5) == 3);

        _sink.Lines.Items.ShouldNotContain(line => line.Seq == 40);
        _pipeline.FootprintOf(DECK)!.Value.Recent.ShouldBe(1);
        _translator.Requests.Items.ShouldAllBe(request => request.Text == "New run.");
    }

    [Test]
    public async Task Accept_WhenSegmentsSent_ShouldLogNeitherHeardNorTranslatedText()
    {
        _roster.Set(DECK, "th", "ja");
        _translator.Throw("th");
        _translator.Fail("ja", TranslationOutcome.TimedOut);

        await AcceptAsync(Segment(40, CaptionKind.Final, "Secret words."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 4);

        _log.Messages.Items.ShouldNotBeEmpty();
        _log.Messages.Items.ShouldAllBe(line => !line.Contains("Secret") && !line.Contains("[th]"));
    }

    [Test]
    public async Task Accept_WhenCleanerCleans_ShouldSendCleanedTextToWatchHeardAndTranslation()
    {
        _cleaner.Enabled = true;
        _roster.Set(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);

        _sink.Lines.Items.Where(line => line.Group != AudienceSlideGroups.Name(DECK, "th")).ShouldAllBe(line => line.Text == "Slice the action first.!");
        _translator.Requests.Items.Single().Text.ShouldBe("Slice the action first.!");
        _records.Cleanups.Items.Single().Outcome.ShouldBe(CleanupOutcome.Cleaned);
    }

    [Test]
    public async Task Accept_WhenCleanerSaysEmpty_ShouldSendNothingAndRecordCleanup()
    {
        _cleaner.Enabled = true;
        _roster.Set(DECK, "th");
        _cleaner.Reply(CleanupOutcome.Empty, "");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Um."));
        await _records.Cleanups.WhenAsync(rows => rows.Count == 1);

        _records.Cleanups.Items.Single().Outcome.ShouldBe(CleanupOutcome.Empty);
        _records.Lines.Items.Count.ShouldBe(1);
        _sink.Lines.Items.ShouldBeEmpty();
        _records.Deliveries.Items.ShouldBeEmpty();
        _translator.Requests.Items.ShouldBeEmpty();
    }

    [Test]
    public async Task Accept_WhenCleanerSlowerThanTimeout_ShouldSendRawTextRecordTimedOutAndLeaveCleanerRunning()
    {
        _cleaner.Enabled = true;
        _cleaner.Hold();

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 1);
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);
        await _records.Cleanups.WhenAsync(rows => rows.Count == 1);

        _sink.Lines.Items.ShouldAllBe(line => line.Text == "Slice the action first.");
        var cleanup = _records.Cleanups.Items.Single();
        cleanup.Outcome.ShouldBe(CleanupOutcome.TimedOut);
        cleanup.ModelId.ShouldBe(CleanupOptions.DEFAULT_MODEL_ID);
        cleanup.Ms.ShouldBe(800);
        _cleaner.Tokens.Items.Single().IsCancellationRequested.ShouldBeFalse();
    }

    [Test]
    public async Task Accept_WhenCleanerDisabled_ShouldNotCallCleanerAndRecordNoCleanup()
    {
        _cleaner.Enabled = false;

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);

        _cleaner.Requests.Items.ShouldBeEmpty();
        _records.Cleanups.Items.ShouldBeEmpty();
        _sink.Lines.Items.ShouldAllBe(line => line.Text == "Slice the action first.");
    }

    [Test]
    public async Task Accept_WhenPartialQueuedBehindSlowCleanup_ShouldSendItAfterTheFinalWithinTimeout()
    {
        _cleaner.Enabled = true;
        _cleaner.Hold();

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 1);
        await AcceptAsync(Segment(41, CaptionKind.Partial, "Then"));
        _sink.Lines.Items.ShouldBeEmpty();
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _sink.Lines.WhenAsync(lines => lines.Count == 4);

        var heardGroup = _sink.Lines.Items.Where(line => line.Group == AudienceSlideGroups.Name(DECK, "en")).ToList();
        heardGroup.Select(line => line.Seq).ShouldBe([40, 41]);
        var watchGroup = _sink.Lines.Items.Where(line => line.Group == DeckHub.AudienceWatchGroupName(DECK)).ToList();
        watchGroup.Select(line => line.Seq).ShouldBe([40, 41]);
    }

    [Test]
    public async Task Accept_WhenCleanerSlowOnFirstLine_ShouldKeepSeqOrderPerGroup()
    {
        _cleaner.Enabled = true;
        _roster.Set(DECK, "th");
        _cleaner.Hold();

        await AcceptAsync(Segment(40, CaptionKind.Final, "First."));
        await AcceptAsync(Segment(41, CaptionKind.Final, "Second."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 1);
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 2);
        _cleaner.Release(1);
        await _sink.Lines.WhenAsync(lines => lines.Count == 6);

        foreach (var group in _sink.Lines.Items.Select(line => line.Group).Distinct())
        {
            _sink.Lines.Items.Where(line => line.Group == group).Select(line => line.Seq).ShouldBe([40, 41]);
        }
    }

    [Test]
    public async Task Accept_WhenRunChangesDuringCleanup_ShouldNotRememberOldRunTextForNewRun()
    {
        _roster.Set(DECK, "th");
        _cleaner.Enabled = true;
        _cleaner.Hold();

        await AcceptAsync(Segment(40, CaptionKind.Final, "Old run words."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 1);
        await GoAsync(CaptionsRunState.Live, Guid.NewGuid());
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _records.Cleanups.WhenAsync(rows => rows.Count == 1);
        await AcceptAsync(Segment(5, CaptionKind.Final, "New run words."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 2);
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);

        _context.Calls.Items.ShouldNotBeEmpty();
        _context.Calls.Items.ShouldAllBe(call => call.Recent.Count == 0);
    }

    [Test]
    public async Task Accept_WhenCleanedTextIsEmptyAfterTextRules_ShouldDropLineAndRecordCleanup()
    {
        _cleaner.Enabled = true;
        _cleaner.Reply(CleanupOutcome.Cleaned, "   ");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Um."));
        await _records.Cleanups.WhenAsync(rows => rows.Count == 1);

        _records.Cleanups.Items.Single().Outcome.ShouldBe(CleanupOutcome.Cleaned);
        _sink.Lines.Items.ShouldBeEmpty();
        _records.Deliveries.Items.ShouldBeEmpty();
    }

    [Test]
    public async Task Accept_WhenCleanerFails_ShouldSendRawTextAndRecordFailed()
    {
        _cleaner.Enabled = true;
        _cleaner.Reply(CleanupOutcome.Failed, "ignored");

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);
        await _records.Cleanups.WhenAsync(rows => rows.Count == 1);

        _sink.Lines.Items.ShouldAllBe(line => line.Text == "Slice the action first.");
        _records.Cleanups.Items.Single().Outcome.ShouldBe(CleanupOutcome.Failed);
    }

    [Test]
    public async Task Accept_WhenCleanupFailsInThePipeline_ShouldSendRawTextAndRecordFailedWithTheModelId()
    {
        _cleaner.Enabled = true;
        _context.Fails = true;

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);
        await _records.Cleanups.WhenAsync(rows => rows.Count == 1);

        _sink.Lines.Items.ShouldAllBe(line => line.Text == "Slice the action first.");
        var cleanup = _records.Cleanups.Items.Single();
        cleanup.Outcome.ShouldBe(CleanupOutcome.Failed);
        cleanup.ModelId.ShouldBe(CleanupOptions.DEFAULT_MODEL_ID);
        _cleaner.Requests.Items.ShouldBeEmpty();
    }

    [Test]
    public async Task Accept_WhenSecondFinalFollowsCleanedFirst_ShouldGiveCleanedTextAsRecent()
    {
        _cleaner.Enabled = true;

        await AcceptAsync(Segment(40, CaptionKind.Final, "First."));
        await AcceptAsync(Segment(41, CaptionKind.Final, "Second."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 4);

        _context.Calls.Items.ShouldContain(call => call.Recent.SequenceEqual(new[] { "First.!" }));
        _context.Calls.Items.ShouldAllBe(call => !call.Recent.Contains("First."));
    }

    [Test]
    public async Task Accept_WhenManyFinalsPrecede_ShouldGiveCleanupAtMostTwentyAndTranslationThree()
    {
        _cleaner.Enabled = true;
        _cleaner.Reply(CleanupOutcome.Unchanged, "x");
        _roster.Set(DECK, "th");

        for (var seq = 40; seq < 66; seq++)
        {
            await AcceptAsync(Segment(seq, CaptionKind.Final, $"L{seq}"));
        }
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 26);
        await _context.Calls.WhenAsync(calls => calls.Count(call => call.To == "th") == 26);

        var last = _cleaner.Requests.Items[25].RecentFinals;
        last.Count.ShouldBe(20);
        last.ShouldAllBe(text => text == "x");
        _context.Calls.Items.Where(call => call.To == "th").Select(call => call.Recent.Count).Max().ShouldBe(3);
    }

    [Test]
    public async Task Accept_WhenRecentFinalsExceedCharacterBudget_ShouldGiveCleanupTheNewestFiveInOrder()
    {
        _cleaner.Enabled = true;
        _cleaner.Reply(CleanupOutcome.Failed, "ignored");
        var lines = Enumerable.Range(1, 10).Select(number => $"P{number:00}-{new string('x', 296)}").ToList();

        foreach (var (line, index) in lines.Select((line, index) => (line, index)))
        {
            await AcceptAsync(Segment(40 + index, CaptionKind.Final, line));
        }
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 10);

        var window = _cleaner.Requests.Items[9].RecentFinals;
        window.ShouldBe(lines.Skip(4).Take(5).ToList());
        window.Sum(text => text.Length).ShouldBe(1500);
    }

    [Test]
    public async Task Accept_WhenOneRecentFinalExceedsCharacterBudget_ShouldGiveCleanupAnEmptyWindow()
    {
        _cleaner.Enabled = true;
        _cleaner.Reply(CleanupOutcome.Failed, "ignored");

        await AcceptAsync(Segment(40, CaptionKind.Final, new string('y', 1600)));
        await AcceptAsync(Segment(41, CaptionKind.Final, "Next."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 2);

        _cleaner.Requests.Items[1].RecentFinals.ShouldBeEmpty();
    }

    [Test]
    public async Task Accept_WhenFinalAndPartialAreSent_ShouldAddOnlyTheFinalOfEachLanguageGroupToHistory()
    {
        _roster.Set(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Partial, "Slice"));
        await AcceptAsync(Segment(41, CaptionKind.Final, "Slice the action first."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 5);
        await _history.Lines.WhenAsync(lines => lines.Count == 2);

        _history.Lines.Items.ShouldAllBe(line => line.Kind == CaptionKind.Final && line.Seq == 41);
        _history.Lines.Items.Select(line => line.Group).ShouldBe([AudienceSlideGroups.Name(DECK, "en"), AudienceSlideGroups.Name(DECK, "th")], ignoreOrder: true);
    }

    [Test]
    public async Task Accept_WhenCleanerDisabledAndCorrectionMatches_ShouldSendCorrectedText()
    {
        _corrections.List = [new DeckCorrection("cube", "kube")];

        await AcceptAsync(Segment(40, CaptionKind.Final, "We use cube today."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);

        _sink.Lines.Items.ShouldAllBe(line => line.Text == "We use kube today.");
    }

    [Test]
    public async Task Accept_WhenCleanerTimesOutAndCorrectionMatches_ShouldSendCorrectedRawText()
    {
        _cleaner.Enabled = true;
        _cleaner.Hold();
        _corrections.List = [new DeckCorrection("cube", "kube")];

        await AcceptAsync(Segment(40, CaptionKind.Final, "We use cube today."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 1);
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);

        _sink.Lines.Items.ShouldAllBe(line => line.Text == "We use kube today.");
    }

    [Test]
    public async Task Accept_WhenLateCleanerReturnsDifferentText_ShouldSendRevisionOneToEveryGroupAfterTheFirstSend()
    {
        _cleaner.Enabled = true;
        _roster.Set(DECK, "th");
        _cleaner.Reply(CleanupOutcome.Cleaned, "Slice the action first, please.");
        _cleaner.Hold();

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 1);
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _sink.Lines.WhenAsync(lines => lines.Count == 3);
        _cleaner.Release(0);
        await _sink.Lines.WhenAsync(lines => lines.Count == 6);

        _sink.Lines.Items.Select(line => line.Group).Distinct().Count().ShouldBe(3);
        foreach (var group in _sink.Lines.Items.Select(line => line.Group).Distinct())
        {
            _sink.Lines.Items.Where(line => line.Group == group).Select(line => (line.Seq, line.Revision)).ShouldBe([(40, 0), (40, 1)]);
        }
        _sink.Lines.Items.Where(line => line.Revision == 1 && line.Group != AudienceSlideGroups.Name(DECK, "th")).ShouldAllBe(line => line.Text == "Slice the action first, please.");
        _translator.Requests.Items.Select(request => request.Text).ShouldBe(["Slice the action first.", "Slice the action first, please."]);
        _records.Deliveries.Items.Count.ShouldBe(2);
    }

    [Test]
    public async Task Accept_WhenLateCleanerReturnsDifferentText_ShouldAddRevisionToHistoryAndRecordCleanupAgain()
    {
        _cleaner.Enabled = true;
        _roster.Set(DECK, "th");
        _cleaner.Reply(CleanupOutcome.Cleaned, "Slice the action first, please.");
        _cleaner.Hold();

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 1);
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _records.Cleanups.WhenAsync(rows => rows.Count == 1);
        _cleaner.Release(0);
        await _records.Cleanups.WhenAsync(rows => rows.Count == 2);
        await _history.Lines.WhenAsync(lines => lines.Count == 4);

        _records.Cleanups.Items.Select(row => row.Outcome).ShouldBe([CleanupOutcome.TimedOut, CleanupOutcome.Cleaned]);
        _history.Lines.Items.Where(line => line.Revision == 1).Select(line => line.Group).ShouldBe([AudienceSlideGroups.Name(DECK, "en"), AudienceSlideGroups.Name(DECK, "th")], ignoreOrder: true);
    }

    [TestCase(CleanupOutcome.Empty, "")]
    [TestCase(CleanupOutcome.Unchanged, "Slice the action first.")]
    [TestCase(CleanupOutcome.Failed, "Slice the action first, please.")]
    [TestCase(CleanupOutcome.TimedOut, "Slice the action first, please.")]
    [TestCase(CleanupOutcome.Cleaned, "Slice the action first.")]
    [TestCase(CleanupOutcome.Cleaned, "  Slice the action first.  ")]
    public async Task Accept_WhenLateCleanerResultIsNotARevision_ShouldSendNothingMore(CleanupOutcome outcome, string text)
    {
        _cleaner.Enabled = true;
        _cleaner.InlineRelease = true;
        _cleaner.Reply(outcome, text);
        _cleaner.Hold();

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 1);
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);
        _cleaner.Release(0);
        _cleaner.Enabled = false;
        await AcceptAsync(Segment(41, CaptionKind.Final, "Next."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 4);

        _sink.Lines.Items.ShouldAllBe(line => line.Revision == 0);
        _records.Cleanups.Items.Count.ShouldBe(1);
    }

    [Test]
    public async Task Accept_WhenRunEndsBeforeLateCleanerReturns_ShouldSendNoRevision()
    {
        _cleaner.Enabled = true;
        _cleaner.InlineRelease = true;
        _cleaner.Reply(CleanupOutcome.Cleaned, "Slice the action first, please.");
        _cleaner.Hold();

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 1);
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);
        await GoAsync(CaptionsRunState.Live, Guid.NewGuid());
        _cleaner.Release(0);
        _cleaner.Enabled = false;
        await AcceptAsync(Segment(5, CaptionKind.Final, "New run."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 4);

        _sink.Lines.Items.ShouldAllBe(line => line.Revision == 0);
        _history.Lines.Items.ShouldAllBe(line => line.Revision == 0);
        _records.Cleanups.Items.Count.ShouldBe(1);
    }

    [Test]
    public async Task Accept_WhenCaptionsGoOffBeforeLateCleanerReturns_ShouldSendNoRevision()
    {
        _cleaner.Enabled = true;
        _cleaner.InlineRelease = true;
        _cleaner.Reply(CleanupOutcome.Cleaned, "Slice the action first, please.");
        _cleaner.Hold();

        await AcceptAsync(Segment(40, CaptionKind.Final, "Slice the action first."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 1);
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _sink.Lines.WhenAsync(lines => lines.Count == 2);
        await GoAsync(CaptionsRunState.Off, _run);
        _cleaner.Release(0);
        _cleaner.Enabled = false;
        await GoAsync(CaptionsRunState.Live, Guid.NewGuid());
        await AcceptAsync(Segment(5, CaptionKind.Final, "Again."));
        await _sink.Lines.WhenAsync(lines => lines.Count == 4);

        _sink.Lines.Items.ShouldAllBe(line => line.Revision == 0);
        _records.Cleanups.Items.Count.ShouldBe(1);
    }

    [Test]
    public async Task Accept_WhenLateRevisionAndNextFinalShareAGroup_ShouldKeepTheGroupsChainOrder()
    {
        _cleaner.Enabled = true;
        _roster.Set(DECK, "th");
        _cleaner.Reply(CleanupOutcome.Cleaned, "First, please.");
        _cleaner.Hold();
        _translator.Hold("th");
        var thai = AudienceSlideGroups.Name(DECK, "th");

        await AcceptAsync(Segment(40, CaptionKind.Final, "First."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 1);
        _clock.Advance(TimeSpan.FromMilliseconds(800));
        await _translator.WhenCalled("th", 1);
        _translator.ReleaseCall("th", 0);
        await _sink.Lines.WhenAsync(lines => lines.Any(line => line.Group == thai));
        await AcceptAsync(Segment(41, CaptionKind.Final, "Second."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 2);
        _cleaner.Release(1);
        await _translator.WhenCalled("th", 2);
        // 41's send joins the group's chain just after its translation starts. The finals are taken in one at a time, so once
        // 42 is at the cleaner (where it stays), 41's send is in the chain.
        await AcceptAsync(Segment(42, CaptionKind.Final, "Third."));
        await _cleaner.Requests.WhenAsync(requests => requests.Count == 3);
        _cleaner.Release(0);
        await _translator.WhenCalled("th", 3);
        _translator.ReleaseCall("th", 2);
        _translator.ReleaseCall("th", 1);
        await _sink.Lines.WhenAsync(lines => lines.Count(line => line.Group == thai) == 3);

        _sink.Lines.Items.Where(line => line.Group == thai).Select(line => (line.Seq, line.Revision)).ShouldBe([(40, 0), (41, 0), (40, 1)]);
    }

    private TranslatingCaptionPipeline NewPipeline(int intervalMs)
        => new(_sink, _roster, _room, _services.GetRequiredService<IServiceScopeFactory>(), _clock, _corrections, _cleaner, Settings(), Partials(intervalMs), _history, _gate, _rig.Signals, _log);

    // Swaps the setup's pipeline for one with this partial translation interval (0: off).
    private void UsePipeline(int intervalMs)
    {
        _pipeline.Dispose();
        _pipeline = NewPipeline(intervalMs);
    }

    private static PartialTranslationSettings Partials(int intervalMs)
        => new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Captions:PartialTranslation:IntervalMs"] = intervalMs.ToString(CultureInfo.InvariantCulture) }).Build());

    private static CleanupSettings Settings()
        => new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Captions:Cleanup:TimeoutMs"] = "800" }).Build());

    // The services the pipeline resolves per final, with the fakes in them.
    private IServiceProvider Provider(IServiceCollection services)
        => new DefaultServiceProviderFactory().CreateServiceProvider(services
            .AddSingleton<ITranslator>(_translator)
            .AddSingleton<ICaptionRecords>(_records)
            .AddSingleton<ICaptionContextBuilder>(_context)
            .AddSingleton<IScreenCaptions>(_screen)
            .AddSingleton<ICaptionDebug>(_debug));

    private async ValueTask AcceptAsync(CaptionSegment segment) => await _pipeline.AcceptAsync(DECK, segment, await _room.CurrentAsync(DECK), CancellationToken.None);

    private Task<CaptionsRoomState> GoAsync(CaptionsRunState state, Guid run)
        => _room.SetAsync(DECK, new CaptionsRoomState(state, state == CaptionsRunState.Paused ? CaptionsPausedBy.Speaker : null, ["en"], false, run, "connection-1", Guid.NewGuid(), "Sam", 0));

    private static CaptionSegment Segment(long seq, CaptionKind kind, string text)
        => new(seq, kind, "en", 3, 1_700_000_000_000, 120, text, "parakeet", 0.9);
}
