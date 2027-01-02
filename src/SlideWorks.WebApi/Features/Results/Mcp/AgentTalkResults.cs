using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Results.Mcp;

// get_results (K8): a talk's results, or a page of one round's typed answers. Needs edit access (404 "Deck not found"
// otherwise), which is checked before the arguments. Reading an ended talk marks its first read (K6); a page of answers
// marks nothing. Per request.
[RegisterPerRequest]
public class AgentTalkResults(IDeckAccess access, ICurrentActor actor, ITalkList talks, ITalkResults results, ITalkAnswers answers,
    ITalkReads reads, AppDbContext db)
{
    private const string BAD_TALK = "talk: must be a talk's id, as get_results gives it";
    private const string BAD_ROUND = "round: must be a round's id, as get_results gives it";
    private const string TALK_WITH_ROUND = "talk: leave it out when you give round";
    private const string AFTER_WITHOUT_ROUND = "after: give round too";
    private const string NEGATIVE_AFTER = "after: must be 0 or more";
    private const int FIRST = 50;
    private const int PAGE = 100;

    // An AnswerPage with a round, AgentResults without one.
    public async Task<object> ReadAsync(string deckId, string? talk, string? round, int? after, CancellationToken ct)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        var talkId = IdOf(talk, BAD_TALK);
        var roundId = IdOf(round, BAD_ROUND);
        if (talkId != null && roundId != null)
        {
            throw new BadRequestException(TALK_WITH_ROUND);
        }
        if (after != null && roundId == null)
        {
            throw new BadRequestException(AFTER_WITHOUT_ROUND);
        }
        if (after < 0)
        {
            throw new BadRequestException(NEGATIVE_AFTER);
        }
        return roundId is { } page
            ? await answers.PageAsync(deckId, page, after ?? 0, PAGE, ct)
            : await TalkAsync(deckId, talkId, ct);
    }

    private async Task<AgentResults> TalkAsync(string deckId, Guid? asked, CancellationToken ct)
    {
        var list = await talks.ReadAsync(deckId, ct);
        var listed = list.Talks.Select(t => (Id: Guid.Parse(t.Id), t.Joined)).ToList();
        if ((asked ?? (listed.Count > 0 ? listed[0].Id : null)) is not { } chosen)
        {
            return new AgentResults(null, [], [], list.WithoutAnswers);
        }
        var read = await results.ReadAsync(deckId, chosen, FIRST, ct);
        var others = listed.Where(t => t.Id != chosen).ToList();
        var ids = others.Select(t => t.Id).ToList();
        // The list has only a label for when a talk started.
        var starts = await db.AudienceSessions.AsNoTracking()
            .Where(s => ids.Contains(s.Id))
            .Select(s => new { s.Id, s.StartedAt })
            .ToDictionaryAsync(s => s.Id, s => s.StartedAt, ct);
        if (read.EndedAt != null)
        {
            await reads.MarkAsync(chosen, ct);
        }
        return new AgentResults(
            new AgentTalk(read.Id, read.StartedAt.ToUniversalTime(), read.EndedAt?.ToUniversalTime(), read.Joined),
            read.Questions,
            [.. others.Select(t => new AgentOtherTalk(t.Id.ToString(), starts[t.Id].ToUniversalTime(), t.Joined))],
            list.WithoutAnswers);
    }

    private static Guid? IdOf(string? value, string refusal)
    {
        if (value == null)
        {
            return null;
        }
        return Guid.TryParse(value, out var id) ? id : throw new BadRequestException(refusal);
    }
}
