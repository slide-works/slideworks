namespace SlideWorks.WebApi.Features.Polls.Contracts;

// A guest's own answer in the round (V5): the 0-based option positions, ascending, and its revision, which starts at 1 and
// goes up by one on each replace. A question's answer has its Values in the
// guest's order (SW-10 C2) and no Picks. A quiz's answer has ElapsedMs, from the opening to its arrival (C8). It is GuestPollView.Mine and the body of a 200 to PUT /api/join/{code}/poll/answer.
public sealed record MyAnswer(
    IReadOnlyList<int> Picks,
    int Revision,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] string? Text = null,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<int>? Values = null,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] int? ElapsedMs = null);
