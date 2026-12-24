using System.Text.Json;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;

namespace SlideWorks.WebApi.Features.TeamDirectory.Users;

// What a PUT or a PATCH asks of a person; null leaves that part alone.
public sealed record ScimUserChange(string? DisplayName, bool? Active)
{
    // Only replace, on displayName and active, with the attribute in the path or as the properties of a value without one.
    // Every operation is read before anything is written, so one bad one refuses them all.
    public static ScimUserChange From(ScimPatchBody body, string email)
    {
        if (body.Operations is not { Count: > 0 } operations)
        {
            throw new ScimException(StatusCodes.Status400BadRequest, "Operations is required.", "invalidValue");
        }
        var change = new ScimUserChange(null, null);
        foreach (var operation in operations)
        {
            if (!string.Equals(operation?.Op, "replace", StringComparison.OrdinalIgnoreCase))
            {
                throw NotTaken();
            }
            if (operation!.Path is { } path)
            {
                change = change.With(path, operation.Value, email);
            }
            else if (operation.Value is { ValueKind: JsonValueKind.Object } values)
            {
                foreach (var property in values.EnumerateObject())
                {
                    change = change.With(property.Name, property.Value, email);
                }
            }
            else
            {
                throw NotTaken();
            }
        }
        return change;
    }

    private static ScimException NotTaken()
        => new(StatusCodes.Status400BadRequest, "Only replace of displayName and active is taken.", "invalidPath");

    private ScimUserChange With(string attribute, JsonElement? value, string email)
    {
        if (attribute.Equals("active", StringComparison.OrdinalIgnoreCase))
        {
            return this with { Active = ScimActive.From(value) ?? throw Missing("active") };
        }
        var text = value is { ValueKind: JsonValueKind.String } element ? element.GetString() : null;
        if (attribute.Equals("displayName", StringComparison.OrdinalIgnoreCase))
        {
            return this with { DisplayName = ScimUsers.Name(text ?? throw Missing("displayName")) };
        }
        if (attribute.Equals("userName", StringComparison.OrdinalIgnoreCase))
        {
            ScimUsers.CheckUnchanged(text, email);
            return this;
        }
        throw NotTaken();
    }

    private static ScimException Missing(string attribute)
        => new(StatusCodes.Status400BadRequest, $"{attribute} needs a value.", "invalidValue");
}
