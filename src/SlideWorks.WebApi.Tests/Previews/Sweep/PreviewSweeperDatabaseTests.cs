using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Features.Previews.Sweep;
using SlideWorks.WebApi.Infrastructure.Setup;

namespace SlideWorks.WebApi.Tests.PreviewStorage.Sweep;

// Which database the sweeper goes to. It needs none: every query starts with a scope, which is counted.
[TestFixture]
public class PreviewSweeperDatabaseTests
{
    [TestCase(null, false)]
    [TestCase("", false)]
    [TestCase("Host=db", true)]
    public async Task Start_WhenTheDatabaseIsOrIsNotPostgres_ShouldQueryOnlyPostgres(string? connection, bool queries)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [StorageSettings.DB_CONNECTION] = connection })
            .Build();
        var scopes = new CountedScopes();
        using var sweeper = new PreviewSweeper(configuration, scopes, TimeProvider.System, NullLogger<PreviewSweeper>.Instance);

        await sweeper.StartAsync(default);
        await sweeper.SweepAsync(default);
        await sweeper.StopAsync(default);

        (scopes.Count > 0).ShouldBe(queries);
    }

    // No scope can be made, which to the sweep is a database that doesn't answer.
    private sealed class CountedScopes : IServiceScopeFactory
    {
        public int Count { get; private set; }

        public IServiceScope CreateScope()
        {
            Count++;
            throw new InvalidOperationException("There is no database here.");
        }
    }
}
