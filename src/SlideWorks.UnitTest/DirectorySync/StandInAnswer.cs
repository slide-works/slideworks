using System.Text.Json.Nodes;

namespace SlideWorks.UnitTest.DirectorySync;

public sealed record StandInAnswer(int Status, JsonNode? Body = null);
