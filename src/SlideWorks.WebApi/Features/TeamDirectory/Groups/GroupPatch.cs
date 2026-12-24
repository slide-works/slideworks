using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Primitives;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;

namespace SlideWorks.WebApi.Features.TeamDirectory.Groups;

// The operations a PATCH may hold (C3): add and remove on members, also members[value eq "x"], and replace on
// displayName. Every operation is read before any is applied, so one that can't be taken changes nothing.
public static partial class GroupPatch
{
    public static IReadOnlyList<Action<GroupDraft>> From(GroupPatchRequest request)
        => request.Operations is { Count: > 0 } operations
            ? [.. operations.Select(Edit)]
            : throw GroupInput.Invalid("Operations must hold at least one operation.");

    private static Action<GroupDraft> Edit(GroupPatchOperation? operation)
    {
        var op = operation?.Op?.ToLowerInvariant();
        var path = operation?.Path ?? "";
        if (path.Equals("members", StringComparison.OrdinalIgnoreCase))
        {
            if (op == "add")
            {
                var added = Members(operation!.Value);
                return draft => draft.Add(added);
            }
            if (op == "remove")
            {
                // Without a value the whole attribute goes (RFC 7644 section 3.5.2.2).
                if (operation!.Value.ValueKind == JsonValueKind.Undefined)
                {
                    return draft => draft.Clear();
                }
                var removed = Members(operation.Value);
                return draft => draft.Remove(removed);
            }
        }
        if (op == "remove" && OneMember().Match(path) is { Success: true } match)
        {
            var removed = GroupInput.Members([new GroupMemberValue(Filtered(match.Groups["filter"].Value))]);
            return draft => draft.Remove(removed);
        }
        if (op == "replace" && path.Equals(GroupStore.DISPLAY_NAME, StringComparison.OrdinalIgnoreCase))
        {
            var value = operation!.Value;
            var name = GroupInput.Name(value.ValueKind == JsonValueKind.String ? value.GetString() : null);
            return draft => draft.Name = name;
        }
        throw new ScimException(StatusCodes.Status400BadRequest,
            "A PATCH can add and remove members, and replace displayName.", "invalidPath");
    }

    private static IReadOnlyCollection<string> Members(JsonElement value)
        => value.ValueKind == JsonValueKind.Array
            ? GroupInput.Members([.. value.EnumerateArray().Select(Member)])
            : throw GroupInput.Invalid("The value of an operation on members must be a list.");

    private static GroupMemberValue Member(JsonElement entry)
    {
        var value = entry.ValueKind == JsonValueKind.Object
            ? entry.EnumerateObject().FirstOrDefault(property => property.Name.Equals("value", StringComparison.OrdinalIgnoreCase)).Value
            : default;
        return new GroupMemberValue(value.ValueKind == JsonValueKind.String ? value.GetString() : null);
    }

    // The filter inside the brackets reads as a list's filter does.
    private static string Filtered(string filter)
        => ScimFilter.From(new QueryCollection(new Dictionary<string, StringValues> { ["filter"] = filter }), "value")!.Value;

    [GeneratedRegex("""^members\[(?<filter>.*)\]$""", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 1000)]
    private static partial Regex OneMember();
}
