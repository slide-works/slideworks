namespace SlideWorks.WebApi.Features.Results.Contracts;

// What get_results returns without a round (K8): a talk, its questions and the deck's other talks with answers. Talk is
// null and the lists are empty when no talk is listed.
public sealed record AgentResults(
    AgentTalk? Talk,
    IReadOnlyList<TalkQuestion> Questions,
    IReadOnlyList<AgentOtherTalk> OtherTalks,
    int WithoutAnswers);
