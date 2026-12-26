using System.Diagnostics;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Look;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Images;

// image_guide {kind, deck?, template?} (SW-1630 C7): the kind's text, then draw.mjs filled in with the look and a Draft token.
// The texts are a fake with a made-up text, so these tests don't depend on the real contracts/pictures files.
[TestFixture]
[CancelAfter(60000)]
public partial class PictureGuideTests : ApiTestFixture
{
    private const string TEXT = "# Code picture\n\nA made-up text for the tests.";
    private const string HOSTILE_REF = "tpl_</script>\"'x";

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeTemplates.Register(services);
        services.AddSingleton<IPictureTexts>(new FakePictureTexts(TEXT));
    };

    private FakeTemplates Templates => Factory.Services.GetRequiredService<FakeTemplates>();

    [Test]
    public async Task ImageGuide_WhenGivenAKindOnly_ShouldReturnItsTextAndAScriptOnTheDefaultTemplate()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await SlideCalls.OkAsync(agent, "image_guide", new { kind = "code" });

        result.GetProperty("guide").GetString().ShouldBe(TEXT);
        result.GetProperty("script_name").GetString().ShouldBe("draw.mjs");
        result.GetProperty("expires_in_seconds").GetInt32().ShouldBe((int)RenderTokens.LifetimeOf(RenderPurpose.Draft).TotalSeconds);
        var script = result.GetProperty("script").GetString().ShouldNotBeNull();
        script.ShouldContain($"{TestAppFactory.PUBLIC_URL}/render/picture#token=");
        script.ShouldContain("\\u0026template=talk\\u0026version=0");
        script.ShouldNotContain("__PICTURE__");
        TokenIn(script).ShouldNotBeNull();
    }

    [Test]
    public async Task ImageGuide_WhenGivenNoKind_ShouldReturnOnlyTheGuideAndIgnoreDeckAndTemplate()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await SlideCalls.OkAsync(agent, "image_guide", new { deck = "no-such-deck", template = "no-such-template" });

        result.EnumerateObject().Select(p => p.Name).ShouldBe(["guide"]);
    }

    [Test]
    public async Task ImageGuide_WhenTheKindIsGivenOnTheWire_ShouldReturnAnObjectWithAScript()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "image_guide", """{"kind":"code"}""");

        var raw = result.GetRawText();
        result.GetProperty("structuredContent").ValueKind.ShouldBe(JsonValueKind.Object, raw);
        result.GetProperty("structuredContent").GetProperty("script").GetString().ShouldNotBeNullOrEmpty(raw);
        result.GetProperty("structuredContent").GetProperty("script_name").GetString().ShouldBe("draw.mjs", raw);
    }

    [Test]
    public async Task ImageGuide_WhenTheTemplateIsUnknown_ShouldRefuseInCreateDecksWords()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var error = await SlideCalls.ErrorAsync(agent, "image_guide", new { kind = "code", template = "no-such-template" });

        error.ShouldBe("Unknown template 'no-such-template'");
    }

    [Test]
    public async Task ImageGuide_WhenGivenBothADeckAndATemplate_ShouldRefuse()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await SharingApi.CreateDeckAsync(Client);

        var error = await SlideCalls.ErrorAsync(agent, "image_guide", new { kind = "code", deck, template = "talk" });

        error.ShouldBe("Give deck or template, not both");
    }

    [TestCase("nope")]
    [TestCase("Code")]
    [TestCase("../code")]
    [TestCase("code/../../image-guide")]
    [TestCase("")]
    public async Task ImageGuide_WhenTheKindIsUnknown_ShouldRefuseAndListTheKinds(string kind)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var error = await SlideCalls.ErrorAsync(agent, "image_guide", new { kind });

        error.ShouldBe($"kind: no picture called '{kind}'. Use one of: line, before-after, stacked, slope, heatmap, waterfall, small-multiples, architecture, sequence, browser, phones, trace, api, code, scatter, box-plot, confidence-interval");
    }

    [Test]
    public async Task ImageGuide_WhenGivenADeck_ShouldUseTheDecksTemplate()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await CreateDeckAsync(Client, "workshop");

        var result = await SlideCalls.OkAsync(agent, "image_guide", new { kind = "code", deck });

        result.GetProperty("script").GetString().ShouldNotBeNull().ShouldContain("\\u0026template=workshop\\u0026version=0");
    }

    [Test]
    public async Task ImageGuide_WhenTheDeckIsOnAnEarlierVersion_ShouldUseThatVersionsLookAndToken()
    {
        const string Ref = "tpl_pictureversion";
        Templates.Add(Uploaded(Ref, 1));
        Templates.Add(Uploaded(Ref, 2));
        var deck = await CreateDeckAsync(Client, Ref);
        Templates.Add(Uploaded(Ref, 3));
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await SlideCalls.OkAsync(agent, "image_guide", new { kind = "code", deck });

        var script = result.GetProperty("script").GetString().ShouldNotBeNull();
        script.ShouldContain($"\\u0026template={Ref}\\u0026version=2");
        script.ShouldContain("\"templateVersion\":2");
        var token = TokenIn(script);
        var tokens = Factory.Services.GetRequiredService<IRenderTokens>();
        tokens.Validate(token, DraftSubject.Of(Ref, 2), RenderPurpose.Draft).ShouldBeTrue();
        tokens.Validate(token, DraftSubject.Of(Ref, 3), RenderPurpose.Draft).ShouldBeFalse();
    }

    [Test]
    public async Task ImageGuide_WhenTheDeckIsOneYouCanOnlyViewOrDoesNotExist_ShouldAnswerDeckNotFoundEitherWay()
    {
        using var alex = ClientFor(TestUser.Alex);
        var deck = await SharingApi.CreateDeckAsync(alex);
        await SharingApi.PutOkAsync(alex, deck, "named", TestUser.Sam.Email);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var viewOnly = await SlideCalls.ErrorAsync(agent, "image_guide", new { kind = "code", deck });
        var missing = await SlideCalls.ErrorAsync(agent, "image_guide", new { kind = "code", deck = "no-such-deck" });

        viewOnly.ShouldBe("Deck not found");
        missing.ShouldBe("Deck not found");
    }

    [Test]
    public async Task ImageGuide_WhenTemplateAndLookNamesHaveScriptsAndQuotes_ShouldStillGiveAScriptThatParses()
    {
        Templates.Add(Uploaded(HOSTILE_REF, 1) with { Template = Uploaded(HOSTILE_REF, 1).Template with { Label = "</script><img onerror=x>\"'" } });
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await SlideCalls.OkAsync(agent, "image_guide", new { kind = "code", template = HOSTILE_REF });

        var script = result.GetProperty("script").GetString().ShouldNotBeNull();
        script.ShouldNotContain("</script><img");
        var path = Path.Combine(Path.GetTempPath(), $"draw-check-{Guid.NewGuid():N}.mjs");
        await File.WriteAllTextAsync(path, script);
        try
        {
            using var node = Process.Start(new ProcessStartInfo("node", ["--check", path]) { RedirectStandardError = true })!;
            var error = await node.StandardError.ReadToEndAsync();
            await node.WaitForExitAsync();
            node.ExitCode.ShouldBe(0, error);
        }
        finally
        {
            File.Delete(path);
        }
    }

    private async Task<string> CreateDeckAsync(HttpClient owner, string template)
    {
        var response = await owner.PostAsJsonAsync("/api/decks", new { title = "Pictures", template });
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
    }

    private static string TokenIn(string script)
    {
        var match = TokenPattern().Match(script);
        match.Success.ShouldBeTrue(script);
        return match.Groups[1].Value;
    }

    [GeneratedRegex("#token=([^\\\\\"&]+)")]
    private static partial Regex TokenPattern();

    // An uploaded template: the default built-in's structure under a tpl_ ref.
    private static ResolvedTemplate Uploaded(string templateRef, int version)
        => new(new TemplateCatalogue().Default with { Name = templateRef, Label = "Northwind", IsDefault = false }, templateRef, version, BuiltIn: false)
        {
            LatestVersion = version,
        };

    private sealed class FakePictureTexts(string text) : IPictureTexts
    {
        public string? TextOf(string kind) => kind == "code" ? text : null;
    }
}
