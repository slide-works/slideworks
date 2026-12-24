using System.Text.Json;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;

namespace SlideWorks.WebApi.Features.TeamDirectory.Users;

// The active attribute as directories send it: a JSON boolean, or the string "True" or "False" from some of them.
public static class ScimActive
{
    // Null when the body leaves it out. Anything that isn't plainly true or false is a 400, never a guess.
    public static bool? From(JsonElement? value)
        => value switch
        {
            null or { ValueKind: JsonValueKind.Null } => null,
            { ValueKind: JsonValueKind.True } => true,
            { ValueKind: JsonValueKind.False } => false,
            { ValueKind: JsonValueKind.String } text when bool.TryParse(text.GetString(), out var parsed) => parsed,
            _ => throw new ScimException(StatusCodes.Status400BadRequest, "active must be true or false.", "invalidValue"),
        };
}
