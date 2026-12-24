using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Primitives;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

// The paging and filter parsing that every list on the listener uses.
[TestFixture]
public class ScimListTests
{
    [TestCase(null, null, 1, 100)]
    [TestCase("1", "500", 1, 500)]
    [TestCase("501", "501", 501, 500)]
    [TestCase("0", "0", 1, 0)]
    [TestCase("-3", "-1", 1, 0)]
    public void Paging_WhenReadFromTheQuery_ShouldStayInRange(string? startIndex, string? count, int expectedStart, int expectedCount)
    {
        var paging = ScimPaging.From(Query(("startIndex", startIndex), ("count", count)));

        paging.ShouldBe(new ScimPaging(expectedStart, expectedCount));
        paging.Skip.ShouldBe(expectedStart - 1);
    }

    [TestCase("startIndex", "one")]
    [TestCase("count", "1.5")]
    [TestCase("count", "99999999999")]
    public void Paging_WhenANumberIsNot_ShouldBeAnInvalidValue(string name, string value)
    {
        var refusal = Should.Throw<ScimException>(() => ScimPaging.From(Query((name, value))));

        refusal.Status.ShouldBe(400);
        refusal.ScimType.ShouldBe("invalidValue");
    }

    [TestCase("""displayName eq "Design" """, "displayName", "Design")]
    [TestCase("""DISPLAYNAME EQ "a \"quoted\" name" """, "displayName", "a \"quoted\" name")]
    [TestCase("""externalId eq "back\\slash" """, "externalId", "back\\slash")]
    [TestCase("""externalId eq "a eq \"b\"" """, "externalId", "a eq \"b\"")]
    [TestCase("""externalId eq "" """, "externalId", "")]
    public void Filter_WhenItIsOneEquality_ShouldReadIt(string filter, string attribute, string value)
    {
        var read = ScimFilter.From(Query(("filter", filter)), "displayName", "externalId");

        read.ShouldBe(new ScimFilter(attribute, value));
    }

    [TestCase("""userName eq "x" """)]
    [TestCase("""displayName co "x" """)]
    [TestCase("""displayName eq x""")]
    [TestCase("""displayName eq "a"b" """)]
    [TestCase("""displayName eq "x" or externalId eq "y" """)]
    [TestCase("""displayName eq "bad \q escape" """)]
    [TestCase("""displayName eq "open""")]
    [TestCase("")]
    public void Filter_WhenItIsAnythingElse_ShouldBeAnInvalidFilter(string filter)
    {
        var refusal = Should.Throw<ScimException>(() => ScimFilter.From(Query(("filter", filter)), "displayName", "externalId"));

        refusal.Status.ShouldBe(400);
        refusal.ScimType.ShouldBe("invalidFilter");
    }

    [Test]
    public void Filter_WhenThereIsNone_ShouldBeNull()
    {
        ScimFilter.From(Query(), "displayName").ShouldBeNull();
    }

    private static QueryCollection Query(params (string Name, string? Value)[] values)
        => new(values.Where(pair => pair.Value != null).ToDictionary(pair => pair.Name, pair => new StringValues(pair.Value)));
}
