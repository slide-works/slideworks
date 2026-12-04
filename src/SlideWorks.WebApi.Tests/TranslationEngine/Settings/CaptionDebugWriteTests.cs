using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// PUT /api/admin/translations/debug: the caption debug switch. Off with no row; the first switch makes the one row, later
// ones change it in place, and every answer and GET carry captionDebug.
[TestFixture]
public class CaptionDebugWriteTests : TranslationSettingsFixture
{
    [Test]
    public async Task PutDebug_WhenSwitchedOnThenOff_ShouldStoreItInOneRowAndShowItInTheView()
    {
        (await CaptionDebugAsync(await Client.GetAsync(BASE))).ShouldBeFalse();
        (await DebugRowsAsync()).ShouldBeEmpty();

        var on = await Client.PutAsJsonAsync($"{BASE}/debug", new { on = true });
        on.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await CaptionDebugAsync(on)).ShouldBeTrue();
        (await CaptionDebugAsync(await Client.GetAsync(BASE))).ShouldBeTrue();
        var row = (await DebugRowsAsync()).ShouldHaveSingleItem();
        (row.Id, row.CaptionDebug, row.ChangedByUserId).ShouldBe((TranslationDebugSettingsRow.SINGLE_ID, true, await AdaIdAsync()));

        var off = await Client.PutAsJsonAsync($"{BASE}/debug", new { on = false });
        off.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await CaptionDebugAsync(off)).ShouldBeFalse();
        (await DebugRowsAsync()).ShouldHaveSingleItem().CaptionDebug.ShouldBeFalse();
    }

    [Test]
    public async Task PutDebug_WhenOnIsMissing_ShouldReturn400()
    {
        var refused = await Client.PutAsJsonAsync($"{BASE}/debug", new { });

        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    private static async Task<bool> CaptionDebugAsync(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("captionDebug").GetBoolean();

    private async Task<IReadOnlyList<TranslationDebugSettingsRow>> DebugRowsAsync()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.TranslationDebugSettings.AsNoTracking().ToListAsync();
    }
}
