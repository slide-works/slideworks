using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Tests.Support.Storage;

public static class DbContextTestExtensions
{
    // Configures the app's database context, whichever provider the host runs on. AppDbContext is the type features inject,
    // but the options belong to its provider's context (SqliteAppDbContext, PostgresAppDbContext), so an interceptor is
    // added to both: only the one the host's settings select is ever built.
    public static IServiceCollection ConfigureAppDbContext(this IServiceCollection services, Action<DbContextOptionsBuilder> configure)
        => services.ConfigureDbContext<SqliteAppDbContext>(configure).ConfigureDbContext<PostgresAppDbContext>(configure);
}
