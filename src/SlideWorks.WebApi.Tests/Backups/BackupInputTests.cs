using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.WebApi.Features.Backups;

namespace SlideWorks.WebApi.Tests.Backups;

// A missing value must reach the app's own refusal, not ASP.NET's ProblemDetails.
[TestFixture]
public class BackupInputTests : ApiTestFixture
{
    [TestCase(typeof(BackupSettingsInput))]
    [TestCase(typeof(BackupDestinationInput))]
    [TestCase(typeof(BackupS3Input))]
    [TestCase(typeof(BackupFolderInput))]
    [TestCase(typeof(BackupScheduleInput))]
    public void Input_WhenEveryValueIsMissing_ShouldStillBind(Type input)
    {
        var json = Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions;
        var metadata = Factory.Services.GetRequiredService<IModelMetadataProvider>().GetMetadataForType(input);

        var parameters = metadata.BoundConstructor.ShouldNotBeNull().BoundConstructorParameters.ShouldNotBeNull();
        parameters.ShouldNotBeEmpty();
        parameters.Where(p => p.IsRequired).Select(p => p.ParameterName).ShouldBeEmpty();
        JsonSerializer.Deserialize("{}", input, json).ShouldNotBeNull();
    }
}
