using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Features.Sharing.Views;
using SlideWorks.WebApi.Features.TeamDirectory.Views;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Contracts;

// The records behind the samples that team sharing changed or added: each sample read into its record with the app's JSON
// options and written back must be the sample again, so neither has a field the other lacks.
[TestFixture]
public class TeamDirectoryRecordShapeTests : ApiTestFixture
{
    [TestCase("playbooks.json", typeof(PlaybooksView))]
    [TestCase("playbook-editor.json", typeof(PlaybookEditorView))]
    [TestCase("pages.json", typeof(PagesView))]
    [TestCase("page-editor.json", typeof(PageEditorView))]
    [TestCase("team-search.json", typeof(TeamSearchView))]
    [TestCase("team-people.json", typeof(TeamPeopleView))]
    [TestCase("item-sharing.json", typeof(ItemSharingView))]
    public void Record_WhenReadFromItsSample_ShouldWriteTheSameJson(string file, Type record)
    {
        var options = Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions;
        var sample = File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), file));

        var written = JsonSerializer.Serialize(JsonSerializer.Deserialize(sample, record, options), record, options);

        JsonNode.DeepEquals(JsonNode.Parse(written), JsonNode.Parse(sample)).ShouldBeTrue($"{file} differs from {record.Name}: {written}");
    }
}
