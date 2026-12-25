using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Polls.Contracts;

// A question's "room" in a tally (SW-10 C5): one number per text, or JSON null while the receiver may not see results. A
// type of its own, so that a tally can say null on a question and leave the member out on a poll.
[JsonConverter(typeof(TallyRoomConverter))]
public sealed record TallyRoom(IReadOnlyList<decimal?>? Numbers);
