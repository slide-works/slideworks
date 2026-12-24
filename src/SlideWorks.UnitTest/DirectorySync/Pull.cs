using System.Text.Json.Nodes;

namespace SlideWorks.UnitTest.DirectorySync;

// What a deployment's own script writes: the teams as the directory has them.
public static class Pull
{
    public static string Of(params JsonObject[] teams)
        => new JsonObject { ["groups"] = new JsonArray([.. teams]) }.ToJsonString();

    public static JsonObject Team(string id, string name, params string[] emails)
        => new()
        {
            ["id"] = id,
            ["name"] = name,
            ["emails"] = new JsonArray([.. emails.Select(e => (JsonNode)JsonValue.Create(e))]),
        };
}
