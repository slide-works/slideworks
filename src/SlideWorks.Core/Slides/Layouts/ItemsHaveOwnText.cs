using System.Text.Json;

namespace SlideWorks.Core.Slides.Layouts;

// The rule of the question layouts' lists: people tell the items apart by their text on the phones, so two can't read
// the same (trimmed, ignoring case).
public static class ItemsHaveOwnText
{
    public static void Check(JsonElement slots, string list, string noun, string path, SlotValidation validation)
    {
        var seen = new List<string>();
        foreach (var (item, index) in slots.GetProperty(list).EnumerateArray().Select((e, i) => (e.GetString()!, i)))
        {
            var text = item.Trim().ToLowerInvariant();
            if (seen.IndexOf(text) is var first and >= 0)
            {
                validation.Fail($"{path}.{list}[{index}]", $"the same text as {list}[{first}]; each {noun} needs its own text");
                return;
            }

            seen.Add(text);
        }
    }
}
