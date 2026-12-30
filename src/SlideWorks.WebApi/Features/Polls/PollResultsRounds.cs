using Agoda.IoC.Core;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Polls;

// One opened round as get_poll_results gives it (V9, SW-10 C10), for a slide's poll or question and for a quick poll. A
// closed round is its Final snapshot, so it reads nothing; an open one reads its live tally and who has joined. Per request.
[RegisterPerRequest]
public class PollResultsRounds(IPollTallies tallies, IAudienceRoster roster)
{
    // layout, slotsJson and options are what the round's poll asks now; a closed round keeps its own.
    public async Task<PollResultsRound> OfAsync(PollRound round, string layout, string slotsJson, IReadOnlyList<string> options)
        => round.ClosedAt != null ? Closed(round) : await OpenAsync(round, layout, slotsJson, options);

    private static PollResultsRound Closed(PollRound round)
    {
        var final = round.Final!;
        var joined = round.JoinedAtClose ?? 0;
        // A question's Shape starts with its layout, which is its type (C1).
        var type = final.Results == null ? null : round.Shape?.Split(':')[0];
        var settings = type == null ? null : SettingsOf(round, QuestionTypes.Find(type));
        return new PollResultsRound(round.Number, false, final.Options, final.Answered, joined, Rate(final.Answered, joined), final.Counts, type, settings, final.Results?.ForAgent());
    }

    private async Task<PollResultsRound> OpenAsync(PollRound round, string layout, string slotsJson, IReadOnlyList<string> options)
    {
        var joined = await roster.CountAsync(round.SessionId.ToString());
        if (QuestionTypes.Find(layout) is { } type)
        {
            var question = await tallies.ReadQuestionAsync(round.Id.ToString(), type, PollReader.AskOf(layout, slotsJson)!, options.Count, withDots: true);
            return new PollResultsRound(round.Number, true, options, question.Answered, joined, Rate(question.Answered, joined), [], layout, SettingsOf(round, type), question.Results.ForAgent());
        }
        var tally = await tallies.ReadAsync(round.Id.ToString(), options.Count);
        return new PollResultsRound(round.Number, true, options, tally.Answered, joined, Rate(tally.Answered, joined), tally.Counts);
    }

    private static QuestionRoundSettings? SettingsOf(PollRound round, IQuestionType? type)
        => round.Shape == null ? null : type?.Settings(round.Shape);

    // Capped at 1: guests who answered and then left leave more answers than joined, and the raw numbers stay as they are.
    private static double Rate(int answered, int joined) => joined == 0 ? 0 : Math.Min(1, (double)answered / joined);
}
