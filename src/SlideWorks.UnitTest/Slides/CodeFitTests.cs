using System.Text.Json.Nodes;
using SlideWorks.Core.Slides;

namespace SlideWorks.UnitTest.Slides;

// src/contracts/code-fit.json is the table both CodeFit (Core) and the client's codeFit.ts are pinned to. The rows
// were worked out by hand from the formula in C1, not from this code.
[TestFixture]
public class CodeFitTests
{
    private static IEnumerable<TestCaseData> Rows() =>
        JsonNode.Parse(File.ReadAllText(ContractFiles.PathOf("code-fit.json")))!["rows"]!.AsArray()
            .Select(row => new TestCaseData(row).SetArgDisplayNames(row!["note"]!.GetValue<string>()));

    [TestCaseSource(nameof(Rows))]
    public void FontSize_WhenRowOfTheTable_ShouldGiveItsSize(JsonNode row)
    {
        var panels = row["panels"]!.AsArray()
            .Select(p => new CodeExtent(p!["lines"]!.GetValue<int>(), p["columns"]!.GetValue<int>()))
            .ToArray();

        var size = CodeFit.FontSize(panels, row["width"]!.GetValue<int>(), row["height"]!.GetValue<int>());

        size.ShouldBe(row["fontSize"]?.GetValue<int>());
    }

    [Test]
    public void Table_WhenRead_ShouldHaveTheRowsTheContractNames()
    {
        var rows = Rows().Select(r => (JsonNode)r.Arguments[0]!).ToList();

        rows.Count.ShouldBeGreaterThanOrEqualTo(20);
        rows.Any(r => r["fontSize"] is null).ShouldBeTrue();
        rows.Select(r => (r["width"]!.GetValue<int>(), r["height"]!.GetValue<int>())).Distinct()
            .ShouldBe([(1680, 580), (1680, 470), (936, 580), (856, 840), (820, 620)], ignoreOrder: true);
        rows.Any(r => r["panels"]!.AsArray().Any(p => p!["wide"] is not null)).ShouldBeTrue();
    }

    [Test]
    public void Columns_WhenTheLineIsWide_ShouldCountEachWideCharacterAsTwo()
    {
        CodeFit.Columns("日本語").ShouldBe(6);
        CodeFit.Columns("ab日").ShouldBe(4);
    }

    [Test]
    public void Columns_WhenTheLineHasARocketAndACar_ShouldCountEachAsTwo()
    {
        // The same line as codeFit.test.ts: rocket, space, deploy, space, car.
        CodeFit.Columns("\U0001F680 deploy \U0001F697").ShouldBe(12);
    }

    [Test]
    public void Columns_WhenTheLineHasACombiningMark_ShouldCountItWithItsLetter()
    {
        CodeFit.Columns("éx").ShouldBe(2);
    }

    [Test]
    public void Extent_WhenTheTextHasABlankLine_ShouldCountThatLine()
    {
        CodeFit.Extent("a\n\nbcd").ShouldBe(new CodeExtent(3, 3));
    }

    [Test]
    public void Extent_WhenFiftyFiveWideCharactersFormTheLine_ShouldFitAt24()
    {
        var extent = CodeFit.Extent(new string('日', 55));

        extent.ShouldBe(new CodeExtent(1, 110));
        CodeFit.FontSize([extent], 1680, 580).ShouldBe(24);
    }

    [Test]
    public void FontSize_WhenNoPanel_ShouldBeNull()
    {
        CodeFit.FontSize([], 1680, 580).ShouldBeNull();
    }
}
