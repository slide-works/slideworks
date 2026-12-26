using System.Diagnostics;
using System.Net;

namespace SlideWorks.LoadTest;

// When the round under a time limit ends, on the tool's own stopwatch, worked out from one view read: the view's clock
// says how much was left when the server sent it, and the server sent it between ViewSent and ViewReceived. No wall
// clock of the tool's is read, so it need not agree with the server's.
//
// Whether an answer arrived in time is the server's call: it stamps the time the app started on the request and, when
// that is after the round's end, refuses with "late": true. The first answer of a guest to the round the phone was just
// shown has nothing else to be stale about, so a 409 without "late" means the server had it in time and still refused it.
// A "late" refusal is checked in one direction: if its response was here while the round certainly still had time, it
// cannot have arrived late.
public sealed record RoundEnd(long ViewSent, long ViewReceived, TimeSpan LeftInView)
{
    // For timing the answers. It puts the end late by at most the view's journey back, so an answer sent at the very end
    // may rightly be refused as late.
    public TimeSpan Left(long at) => LeftInView - Stopwatch.GetElapsedTime(ViewReceived, at);

    public bool CertainlyOpen(long at) => Stopwatch.GetElapsedTime(ViewSent, at) <= LeftInView;

    public AnswerVerdict Judge(HttpStatusCode status, PollWire.Refusal? refusal, long responseAt) => status switch
    {
        HttpStatusCode.OK => AnswerVerdict.Accepted,
        HttpStatusCode.Conflict when refusal?.Error == PollWire.STALE =>
            refusal.Late && !CertainlyOpen(responseAt) ? AnswerVerdict.RefusedLate : AnswerVerdict.RefusedInTime,
        _ => AnswerVerdict.Failed,
    };
}
