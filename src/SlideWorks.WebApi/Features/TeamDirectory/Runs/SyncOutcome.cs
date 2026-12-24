using System.Text;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;

namespace SlideWorks.WebApi.Features.TeamDirectory.Runs;

// How a run ended, ready to store: a synced run has no message, and a message fits its column.
public sealed record SyncOutcome(
    DirectorySyncResult Result,
    string? Message,
    int GroupsAdded = 0,
    int GroupsRenamed = 0,
    int GroupsDeleted = 0,
    int MembersAdded = 0,
    int MembersRemoved = 0)
{
    public static SyncOutcome Failed(string message) => new(DirectorySyncResult.Failed, message);

    // The report as an outcome, or a 400.
    public static SyncOutcome From(SyncRunReport report)
    {
        var result = report.Result switch
        {
            "synced" => DirectorySyncResult.Synced,
            "failed" => DirectorySyncResult.Failed,
            "refused" => DirectorySyncResult.Refused,
            _ => throw Invalid("result must be synced, failed or refused."),
        };
        return new SyncOutcome(
            result,
            result == DirectorySyncResult.Synced ? null : Fit(report.Message),
            Count(report.GroupsAdded, "groupsAdded"),
            Count(report.GroupsRenamed, "groupsRenamed"),
            Count(report.GroupsDeleted, "groupsDeleted"),
            Count(report.MembersAdded, "membersAdded"),
            Count(report.MembersRemoved, "membersRemoved"));
    }

    private static int Count(int? count, string name)
        => count is >= 0 ? count.Value : throw Invalid($"{name} must be a number, 0 or more.");

    private static ScimException Invalid(string detail) => new(StatusCodes.Status400BadRequest, detail, "invalidValue");

    // Cut to the column between characters, without the NUL that Postgres can't store. A long message is cut rather
    // than refused: refusing it would lose the result of the run.
    private static string? Fit(string? message)
    {
        if (message is null)
        {
            return null;
        }
        var fitted = new StringBuilder();
        foreach (var rune in message.EnumerateRunes())
        {
            if (rune.Value == 0)
            {
                continue;
            }
            if (fitted.Length + rune.Utf16SequenceLength > DirectorySyncRun.MESSAGE_MAX)
            {
                break;
            }
            fitted.Append(rune.ToString());
        }
        return fitted.Length == 0 ? null : fitted.ToString();
    }
}
