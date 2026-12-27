using System.Text.Json;
using System.Text.Json.Nodes;

namespace SlideWorks.Core.Slides;

// A JSON true or false.
public sealed class BooleanSlot : ISlotType
{
    public string Expected => "true or false";

    public string Kind => "true or false";

    public JsonObject ToJsonSchema() => new() { ["type"] = "boolean" };

    public void Validate(JsonElement value, string path, SlotValidation validation)
    {
        if (value.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
        {
            validation.Fail(path, $"expected {Expected}");
        }
    }
}
