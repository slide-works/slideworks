using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Polls;

// The real tally (V5, D18), counted from the database on every read, with rounds and answers written by PollRowSeed, as the
// answer writer would have committed them, and ApplyAsync called as the writer calls it after its commit. Every test seeds a
// deck and a round of its own and reads only that round.
[TestFixture]
[CancelAfter(60000)]
public class PollTallyTests : PollTestFixture
{
    private const int OPTIONS = 3;

    private IPollTallies Tallies => Factory.Services.GetRequiredService<IPollTallies>();

    [Test]
    public async Task Tally_WhenAnAnswerIsReplaced_ShouldMoveTheCount()
    {
        var (round, roundRef) = await OpenRoundAsync();
        await Rows.AnswerAsync(Guid.Parse(round), "guest-a", 0);
        await Tallies.ApplyAsync(roundRef, [], [0]);
        var first = await Tallies.ReadAsync(round, OPTIONS);
        await Rows.AnswerAsync(Guid.Parse(round), "guest-a", 2);
        await Tallies.ApplyAsync(roundRef, [0], [2]);
        var replaced = await Tallies.ReadAsync(round, OPTIONS);

        first.Answered.ShouldBe(1);
        first.Counts.ShouldBe([1, 0, 0]);
        replaced.Answered.ShouldBe(1);
        replaced.Counts.ShouldBe([0, 0, 1]);
    }

    [Test]
    public async Task Tally_WhenRead_ShouldMatchTheRows()
    {
        var (round, _) = await OpenRoundAsync();
        var id = Guid.Parse(round);
        await Rows.AnswerAsync(id, "guest-a", 0);
        await Rows.AnswerAsync(id, "guest-b", 1);
        await Rows.AnswerAsync(id, "guest-c", 1);
        await Rows.AnswerAsync(id, "guest-c", 2);

        var read = await Tallies.ReadAsync(round, OPTIONS);

        read.Answered.ShouldBe(3);
        read.Counts.ShouldBe([1, 1, 1]);
    }

    [Test]
    public async Task Tally_WhenAnOptionIsAdded_ShouldPadWithZero()
    {
        var (round, roundRef) = await OpenRoundAsync();
        await Rows.AnswerAsync(Guid.Parse(round), "guest-a", 2);

        var padded = await Tallies.ReadAsync(round, OPTIONS + 1);
        await Rows.AnswerAsync(Guid.Parse(round), "guest-b", 3);
        await Tallies.ApplyAsync(roundRef with { OptionCount = OPTIONS + 1 }, [], [3]);
        var picked = await Tallies.ReadAsync(round, OPTIONS + 1);

        padded.Answered.ShouldBe(1);
        padded.Counts.ShouldBe([0, 0, 1, 0]);
        picked.Answered.ShouldBe(2);
        picked.Counts.ShouldBe([0, 0, 1, 1]);
    }

    // Pick several: a guest is one answer however many options it picks.
    [Test]
    public async Task Tally_WhenAGuestPicksSeveral_ShouldCountTheGuestOnce()
    {
        var (round, roundRef) = await OpenRoundAsync();
        await Rows.AnswerAsync(Guid.Parse(round), "guest-a", 0, 2);
        await Tallies.ApplyAsync(roundRef, [], [0, 2]);
        await Rows.AnswerAsync(Guid.Parse(round), "guest-a", 1, 2);
        await Tallies.ApplyAsync(roundRef, [0, 2], [1, 2]);
        var read = await Tallies.ReadAsync(round, OPTIONS);

        read.Answered.ShouldBe(1);
        read.Counts.ShouldBe([0, 1, 1]);
    }

    // Reads run while answers are being written: each read counts whole rows only, so with first answers of one pick each the
    // counts always add up to Answered, and the end result counts every answer once.
    [Test]
    public async Task Tally_WhenAnswersAndReadsRunConcurrently_ShouldCountEachAnswerOnce()
    {
        const int answers = 60;
        var (round, roundRef) = await OpenRoundAsync();
        var id = Guid.Parse(round);

        var writing = Task.Run(async () =>
        {
            for (var i = 0; i < answers; i++)
            {
                await Rows.AnswerAsync(id, $"guest-{i}", i % OPTIONS);
                await Tallies.ApplyAsync(roundRef, [], [i % OPTIONS]);
            }
        });
        var reads = Enumerable.Range(0, 30).Select(_ => Task.Run(() => Tallies.ReadAsync(round, OPTIONS))).ToList();
        await WithinAsync(writing);
        var seen = await WithinAsync(Task.WhenAll(reads));
        var end = await Tallies.ReadAsync(round, OPTIONS);

        seen.ShouldAllBe(read => read.Counts.Sum() == read.Answered);
        end.Answered.ShouldBe(answers);
        end.Counts.ShouldBe([answers / OPTIONS, answers / OPTIONS, answers / OPTIONS]);
    }

    // A closed round is counted from its rows too.
    [Test]
    public async Task Tally_WhenTheRoundIsClosed_ShouldAnswerFromTheRows()
    {
        var (round, roundRef) = await OpenRoundAsync();
        var id = Guid.Parse(round);
        await Rows.AnswerAsync(id, "guest-a", 1);
        await Rows.CloseAsync(id, 4);

        await Tallies.ApplyAsync(roundRef, [], [0]);
        var read = await Tallies.ReadAsync(round, OPTIONS);

        read.Answered.ShouldBe(1);
        read.Counts.ShouldBe([0, 1, 0]);
    }

    // A draft round (no OpenedAt, as a discarded draft also has) never counts, and an unknown round reads as no answers.
    [Test]
    public async Task Tally_WhenTheRoundIsADraftOrUnknown_ShouldReadAsNoAnswers()
    {
        var poll = await SeedPollAsync();
        var draft = await Rows.RoundAsync(poll.SlideId, poll.SessionId, PollPhase.Draft);

        var drafted = await Tallies.ReadAsync(draft.Id.ToString(), OPTIONS);
        var unknown = await Tallies.ReadAsync(Guid.NewGuid().ToString(), OPTIONS);

        drafted.Answered.ShouldBe(0);
        drafted.Counts.ShouldBe([0, 0, 0]);
        unknown.Answered.ShouldBe(0);
        unknown.Counts.ShouldBe([0, 0, 0]);
    }

    // ApplyAsync awaits every Changed handler with the round; one that throws neither fails the answer nor stops the next.
    [Test]
    public async Task Apply_WhenAHandlerThrows_ShouldStillCallTheOthers()
    {
        var (round, roundRef) = await OpenRoundAsync();
        await Rows.AnswerAsync(Guid.Parse(round), "guest-a", 1);
        var called = new List<PollRoundRef>();
        using var failing = Tallies.Changed(changed => changed.RoundId == round ? throw new InvalidOperationException("handler failed") : Task.CompletedTask);
        using var recording = Tallies.Changed(changed =>
        {
            if (changed.RoundId == round)
            {
                lock (called)
                {
                    called.Add(changed);
                }
            }
            return Task.CompletedTask;
        });

        await Tallies.ApplyAsync(roundRef, [], [1]);
        var read = await Tallies.ReadAsync(round, OPTIONS);

        called.ShouldBe([roundRef]);
        read.Answered.ShouldBe(1);
    }

    private static async Task WithinAsync(Task task)
    {
        if (await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(20))) != task)
        {
            throw new TimeoutException("The tally did not finish within 20 seconds.");
        }
        await task;
    }

    private static async Task<T> WithinAsync<T>(Task<T> task)
    {
        await WithinAsync((Task)task);
        return await task;
    }

    // An open round on the test's own poll, and the PollRoundRef the answer writer would pass for it.
    private async Task<(string Round, PollRoundRef Ref)> OpenRoundAsync()
    {
        var poll = await SeedPollAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        var id = round.Id.ToString();
        return (id, new PollRoundRef(poll.DeckId, PollKind.Slide, poll.Slide, poll.SlideId, poll.SessionId.ToString(), id, OPTIONS));
    }
}
