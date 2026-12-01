using System.Data.Common;
using System.Net;
using System.Net.Http.Headers;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts.Profile;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Identity.Google;
using SlideWorks.WebApi.Tests.Images;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Profile;

// The lost acknowledgement after the photo's row was really written (the statement's result throws) on a photo upload: the caller sees a failure,
// but the person's row, the photo's blob and the photo's GET all survive, so the photo is complete.
[TestFixture]
[CancelAfter(30000)]
public class ProfilePhotoCommitFailureTests : GoogleSignInFixture
{
    private readonly LostAcknowledgement _lost = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services
        => services.ConfigureAppDbContext(options => options.AddInterceptors(_lost));

    [Test]
    public async Task PostPhoto_WhenTheCommitIsAcknowledgedLost_ShouldKeepTheRowTheBlobAndServeThePhoto()
    {
        var person = TestUser.NewApproved();
        Guid id;
        using (var scope = Factory.Services.CreateScope())
        {
            id = (await TestPeople.SignInAsync(scope.ServiceProvider, person)).Id;
        }
        using var browser = Browser();
        using var signedIn = await SignInAsync(browser, person.GoogleSubject, person.Email, person.Name);
        signedIn.StatusCode.ShouldBe(HttpStatusCode.Redirect);
        var bytes = ImageSeed.SamplePng();
        using var body = new ByteArrayContent(bytes);
        body.Headers.ContentType = MediaTypeHeaderValue.Parse("image/png");
        _lost.Arm();

        using var response = await browser.PostAsync("/api/me/photo", body);

        response.IsSuccessStatusCode.ShouldBeFalse("the caller saw the failure");
        string photoId;
        using (var scope = Factory.Services.CreateScope())
        {
            var user = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.AsNoTracking().SingleAsync(u => u.Id == id);
            photoId = user.PhotoId.ShouldNotBeNull("the commit really happened");
        }
        (await Factory.Services.GetRequiredService<IBlobStore>().ExistsAsync(AvatarFiles.KeyFor(id, photoId), CancellationToken.None)).ShouldBeTrue();
        (await browser.GetByteArrayAsync($"/api/people/{id}/photo/{photoId}")).ShouldBe(bytes);
    }

    // The photo row is one UPDATE, which EF runs without a transaction (it commits itself), so there is no commit event to
    // throw from. Throwing after the statement has run is the same lost acknowledgement: the database holds the row, the
    // caller is told it failed.
    private sealed class LostAcknowledgement : DbCommandInterceptor
    {
        private int _armed;

        public void Arm() => Volatile.Write(ref _armed, 1);

        public override ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand command, CommandExecutedEventData eventData, DbDataReader result, CancellationToken cancellationToken = default)
            => IsPhotoUpdate(command) && Interlocked.Exchange(ref _armed, 0) == 1
                ? throw new IOException("The acknowledgement of the photo update was lost.")
                : base.ReaderExecutedAsync(command, eventData, result, cancellationToken);

        public override ValueTask<int> NonQueryExecutedAsync(DbCommand command, CommandExecutedEventData eventData, int result, CancellationToken cancellationToken = default)
            => IsPhotoUpdate(command) && Interlocked.Exchange(ref _armed, 0) == 1
                ? throw new IOException("The acknowledgement of the photo update was lost.")
                : base.NonQueryExecutedAsync(command, eventData, result, cancellationToken);

        private static bool IsPhotoUpdate(DbCommand command)
            => command.CommandText.StartsWith("UPDATE", StringComparison.Ordinal) && command.CommandText.Contains("PhotoId", StringComparison.Ordinal);
    }
}
