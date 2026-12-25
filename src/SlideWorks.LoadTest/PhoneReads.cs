namespace SlideWorks.LoadTest;

// When a phone on a question reads its view again after a state of the audience feed, as questionAnswerSession.ts follow()
// does: at once when the round is new, its phase moves or the room starts to see the results; and after a random wait when a
// guess's real number is shown to a guest who has answered (askStanding). Written again here, since the tool is not the
// client; change it with that file.
public static class PhoneReads
{
    public enum When
    {
        Never,
        AtOnce,
        AfterAWait,
    }

    // The parts of the activity a phone compares.
    public sealed record Mark(string? Round, string? Phase, bool RoomSeesCounts, int? Answer)
    {
        public static Mark? Of(PollWire.Activity? activity) => activity is null
            ? null
            : new Mark(activity.Round, activity.Phase, activity.RoomSeesCounts, activity.Answer);
    }

    public static When After(Mark before, Mark after, bool answered)
    {
        if (after.Round != before.Round || after.Phase != before.Phase || after.RoomSeesCounts != before.RoomSeesCounts)
        {
            return When.AtOnce;
        }
        return answered && after.Answer is not null && after.Answer != before.Answer ? When.AfterAWait : When.Never;
    }
}
