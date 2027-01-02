using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Usage;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Usage;

// GET and PUT /api/admin/usage, and what they change in GET /api/me. Ada is the admin and Sam isn't.
public static class UsageSwitchTests
{
    private const string ADMIN = "/api/admin/usage";

    [TestFixture]
    public class Untouched : ApiTestFixture
    {
        [Test]
        public async Task Me_WhenNoAdminHasAnswered_ShouldSendCountsAndTellOnlyTheAdmin()
        {
            using var ada = ClientFor(TestUser.Ada);
            using var pending = ClientFor(TestUser.NewPending());

            var (admin, person, waiting) = (await MeAsync(ada), await MeAsync(Client), await MeAsync(pending));

            (await ada.GetFromJsonAsync<JsonElement>(ADMIN)).GetProperty("on").GetBoolean().ShouldBeTrue();
            admin.GetProperty("usageNotice").GetBoolean().ShouldBeTrue();
            person.GetProperty("usageNotice").GetBoolean().ShouldBeFalse();
            person.GetProperty("usage").GetProperty("collector").GetString().ShouldBe(NoFindingsSent.COLLECTOR);
            Guid.TryParse(person.GetProperty("usage").GetProperty("person").GetString(), out _).ShouldBeTrue();
            waiting.GetProperty("usage").ValueKind.ShouldBe(JsonValueKind.Null);
        }

        [Test]
        public async Task Usage_WhenAskedByAnyoneElse_ShouldBeRefused()
        {
            using var anonymous = ClientFor(TestUser.Anonymous);

            (await Client.GetAsync(ADMIN)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
            (await Client.PutAsJsonAsync(ADMIN, new { on = false })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
            (await Client.PostAsync($"{ADMIN}/notice", null)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
            (await anonymous.GetAsync(ADMIN)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        }
    }

    [TestFixture]
    public class Answered : ApiTestFixture
    {
        protected override TestUser SignedInAs => TestUser.Ada;

        [Test]
        public async Task Put_WhenTurnedOffAndOn_ShouldChangeMeAtOnceAndEndTheNotice()
        {
            var off = await Client.PutAsJsonAsync(ADMIN, new { on = false });
            off.StatusCode.ShouldBe(HttpStatusCode.OK);
            (await off.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("on").GetBoolean().ShouldBeFalse();
            (await MeAsync(Client)).GetProperty("usage").ValueKind.ShouldBe(JsonValueKind.Null);

            (await Client.PutAsJsonAsync(ADMIN, new { on = true })).StatusCode.ShouldBe(HttpStatusCode.OK);
            var me = await MeAsync(Client);
            me.GetProperty("usage").ValueKind.ShouldBe(JsonValueKind.Object);
            me.GetProperty("usageNotice").GetBoolean().ShouldBeFalse();
        }

        // The notice was still open on another page when the counts were turned off.
        [Test]
        public async Task AcknowledgeNotice_WhenTheCountsWereTurnedOff_ShouldLeaveThemOff()
        {
            (await Client.PutAsJsonAsync(ADMIN, new { on = false })).EnsureSuccessStatusCode();

            var answer = await Client.PostAsync($"{ADMIN}/notice", null);

            answer.StatusCode.ShouldBe(HttpStatusCode.OK);
            (await answer.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("on").GetBoolean().ShouldBeFalse();
            (await MeAsync(Client)).GetProperty("usage").ValueKind.ShouldBe(JsonValueKind.Null);
        }

        [Test]
        public async Task Put_WhenOnIsMissing_ShouldReturn400()
        {
            var refused = await Client.PutAsJsonAsync(ADMIN, new { });

            refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        }
    }

    [TestFixture]
    public class Acknowledged : ApiTestFixture
    {
        protected override TestUser SignedInAs => TestUser.Ada;

        [Test]
        public async Task AcknowledgeNotice_WhenNobodyHasAnswered_ShouldEndTheNoticeAndKeepSending()
        {
            (await Client.PostAsync($"{ADMIN}/notice", null)).StatusCode.ShouldBe(HttpStatusCode.OK);

            var me = await MeAsync(Client);
            me.GetProperty("usageNotice").GetBoolean().ShouldBeFalse();
            me.GetProperty("usage").ValueKind.ShouldBe(JsonValueKind.Object);
        }
    }

    [TestFixture]
    public class StoredByANewerVersion : ApiTestFixture
    {
        protected override TestUser SignedInAs => TestUser.Ada;

        // No route can store this: it is what a newer version's third choice leaves behind after a rollback.
        [Test]
        public async Task Get_WhenTheStoredChoiceIsUnknown_ShouldReadAsOff()
        {
            (await Client.PutAsJsonAsync(ADMIN, new { on = true })).EnsureSuccessStatusCode();
            using (var scope = Factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                (await db.ServerSettings.ExecuteUpdateAsync(set => set.SetProperty(row => row.Value, "Paused"))).ShouldBe(1);
            }

            var view = await Client.GetFromJsonAsync<JsonElement>(ADMIN);

            view.GetProperty("on").GetBoolean().ShouldBeFalse();
        }
    }

    [TestFixture]
    public class LockedOff : ApiTestFixture
    {
        protected override TestUser SignedInAs => TestUser.Ada;

        protected override Dictionary<string, string?> ExtraConfig => new() { [UsageSettings.ENABLED_KEY] = "false" };

        [Test]
        public async Task Put_WhenTheServersSettingIsOff_ShouldSaveTheChoiceAndStaySilent()
        {
            var answer = await (await Client.PutAsJsonAsync(ADMIN, new { on = true })).Content.ReadFromJsonAsync<JsonElement>();

            (answer.GetProperty("on").GetBoolean(), answer.GetProperty("lockedOff").GetBoolean()).ShouldBe((true, true));
            var me = await MeAsync(Client);
            me.GetProperty("usage").ValueKind.ShouldBe(JsonValueKind.Null);
            me.GetProperty("usageNotice").GetBoolean().ShouldBeFalse();
        }
    }

    private static async Task<JsonElement> MeAsync(HttpClient client) => await client.GetFromJsonAsync<JsonElement>("/api/me");
}
