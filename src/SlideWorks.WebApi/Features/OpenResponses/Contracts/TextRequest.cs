using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.OpenResponses.Contracts;

// The body of PUT /api/join/{code}/slides/{slide}/answer (open-text.json "request"): the round and revision the phone saw,
// and the answer as typed. Revision is still required, so a phone that sends it
// is accepted, and is not compared: the round's id ties the answer to its round.
public record TextRequest(string Round, [property: JsonRequired] int Revision, string Text);
