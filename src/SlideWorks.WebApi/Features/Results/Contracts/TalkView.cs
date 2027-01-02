namespace SlideWorks.WebApi.Features.Results.Contracts;

// GET /api/decks/{id}/results/{talk} (K5). AverageAnswered is a whole percent, null when there is nothing to average.
public sealed record TalkView(
    string Id,
    string StartedOn,
    bool Live,
    int Joined,
    int Minutes,
    int? AverageAnswered,
    IReadOnlyList<TalkQuestion> Questions);
