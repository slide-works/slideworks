using System.Net.Mime;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.DataProtection.Repositories;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Identity.Device;
using SlideWorks.WebApi.Infrastructure.Identity.Gate;
using SlideWorks.WebApi.Infrastructure.Identity.Google;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;

namespace SlideWorks.WebApi.Infrastructure.Setup;

// How people and the browser sign in (K1): Program.cs calls these two hooks, and everything about authentication lives
// here. A person has a cookie session; every endpoint needs an approved person unless it is marked AllowAnonymous or
// names another policy (S3): SignedIn admits a pending person too, and Admin only an admin. Agents on /mcp use their own
// bearer scheme and policy, which McpSetup registers. A phone signs in with a device session (K5): its swd_ secret is a
// bearer on /api and /hubs, and the default scheme is a selector that sends such a request to the device scheme and every
// other one to the cookie, so every policy and endpoint treats a phone exactly as the same person's cookie.
public static class AuthSetup
{
    public const string NOT_SIGNED_IN = "Not signed in";

    public const string NOT_ALLOWED = "Not allowed";

    // The cookie session's cookie. CrossSiteWriteGuard checks any request that carries it, even one with a device bearer.
    public const string SESSION_COOKIE = "sw-session";

    // The data-protection application name on Postgres: one name for every pod, instead of each pod's content root.
    public const string DATA_PROTECTION_APPLICATION = "slideworks";

    private static readonly TimeSpan SESSION_LIFETIME = TimeSpan.FromDays(14);

    public static IServiceCollection AddSlideWorksAuth(this IServiceCollection services)
    {
        services.AddAuthentication(options =>
            {
                options.DefaultScheme = DeviceBearer.SELECTOR_SCHEME;
                // Google's sign-in and POST /api/signout act on the cookie, whatever the request carries.
                options.DefaultSignInScheme = CookieAuthenticationDefaults.AuthenticationScheme;
                options.DefaultSignOutScheme = CookieAuthenticationDefaults.AuthenticationScheme;
            })
            .AddPolicyScheme(DeviceBearer.SELECTOR_SCHEME, DeviceBearer.SELECTOR_SCHEME, options => options.ForwardDefaultSelector = context =>
            {
                if (DeviceBearer.SecretOf(context.Request) != null)
                {
                    return DeviceBearer.SCHEME;
                }

                var proxy = context.RequestServices.GetRequiredService<ProxySignInSettings>();
                if (proxy.IsConfigured && !ProxySignInPaths.IsSkipped(context.Request.Path))
                {
                    return ProxySignInHandler.Scheme;
                }

                return CookieAuthenticationDefaults.AuthenticationScheme;
            })
            .AddScheme<AuthenticationSchemeOptions, DeviceBearerHandler>(DeviceBearer.SCHEME, _ => { })
            .AddScheme<AuthenticationSchemeOptions, ProxySignInHandler>(ProxySignInHandler.Scheme, _ => { })
            .AddCookie(CookieAuthenticationDefaults.AuthenticationScheme, options =>
            {
                options.Cookie.Name = SESSION_COOKIE;
                options.Cookie.HttpOnly = true;
                options.Cookie.SameSite = SameSiteMode.Lax;
                // Secure whenever the request is HTTPS. PublicOriginMiddleware makes the request's scheme the public URL's,
                // so an https SLIDEWORKS_PUBLIC_URL gives a Secure cookie even though TLS ends at a proxy in front.
                options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
                options.ExpireTimeSpan = SESSION_LIFETIME;
                options.SlidingExpiration = true;
                // The SPA owns the sign-in page, so the API never redirects: signed out is a 401 and the client sends the
                // person to /signin.
                options.Events.OnRedirectToLogin = context => WriteErrorAsync(context.Response, StatusCodes.Status401Unauthorized, NOT_SIGNED_IN);
                options.Events.OnRedirectToAccessDenied = context => WriteErrorAsync(context.Response, StatusCodes.Status403Forbidden, NOT_ALLOWED);
                options.Events.OnValidatePrincipal = FollowCurrentAccessAsync;
            });
        services.AddGoogleSignIn();
        services.AddHttpClient(ProxyKeySource.HttpClientName, client =>
            {
                client.Timeout = TimeSpan.FromSeconds(10);
                client.MaxResponseContentBufferSize = 1_048_576;
            })
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false });
        // The fallback (no authorization metadata) and the default (a bare [Authorize]) are both the approved gate, so no
        // endpoint lets a pending person in by forgetting a policy. GateResultHandler writes the 403 bodies.
        var approvedPerson = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().AddRequirements(new ApprovedRequirement()).Build();
        services.AddAuthorizationBuilder()
            .SetFallbackPolicy(approvedPerson)
            .SetDefaultPolicy(approvedPerson)
            .AddPolicy(SignedInPolicy.NAME, policy => policy.RequireAuthenticatedUser())
            .AddPolicy(AdminPolicy.NAME, policy => policy.RequireAuthenticatedUser().AddRequirements(new ApprovedRequirement(), new AdminRequirement()));
        // The session cookie is encrypted with the data-protection key ring. On Postgres the ring lives in the
        // DataProtectionKeys table under one application name, so a cookie one pod issues opens on every pod. On SQLite,
        // outside Development, it is kept on the data volume next to the database, so a restart or a new image doesn't
        // sign everyone out; Development keeps the framework's per-user key store. The provider is chosen when the
        // options are first resolved (C1), after every configuration source has been added.
        services.AddDataProtection();
        services.AddOptions<DataProtectionOptions>().Configure<IConfiguration>((options, configuration) =>
        {
            if (StorageSettings.UsesPostgres(configuration))
            {
                options.ApplicationDiscriminator = DATA_PROTECTION_APPLICATION;
            }
        });
        services.AddOptions<KeyManagementOptions>().Configure<IConfiguration, IHostEnvironment, IServiceProvider, ILoggerFactory>(
            (options, configuration, environment, provider, loggerFactory) =>
            {
                if (StorageSettings.UsesPostgres(configuration))
                {
                    options.XmlRepository = new EntityFrameworkCoreXmlRepository<PostgresAppDbContext>(provider, loggerFactory);
                }
                else if (!environment.IsDevelopment())
                {
                    options.XmlRepository = new FileSystemXmlRepository(new DirectoryInfo(KeysDirectory(configuration)), loggerFactory);
                }
            });
        return services;
    }

    // Authentication and authorization run after static files and routing, so endpoint metadata such as AllowAnonymous
    // applies. PublicOriginMiddleware comes first, then JoinHostRouting (the join host serves only the join paths), so every cookie, the write guard and any sign-in callback URL see the
    // public URL's scheme and host. The write guard sits between authentication and authorization: it needs to know
    // whether the caller is signed in, and it must refuse a cross-site write before any endpoint runs. DeviceBearerGate
    // comes straight after authentication: a refused device secret answers 401 on every /api and /hubs endpoint.
    public static WebApplication UseSlideWorksAuth(this WebApplication app)
    {
        app.UseMiddleware<PublicOriginMiddleware>();
        app.UseMiddleware<JoinHostRouting>();
        app.Use((context, next) =>
        {
            GuestPageHandoff.Apply(context.Request, context.Response);
            return next();
        });
        app.UseAuthentication();
        app.UseMiddleware<DeviceBearerGate>();
        app.UseMiddleware<CrossSiteWriteGuard>();
        app.UseAuthorization();
        return app;
    }

    // A cookie session follows the person's current access on every request (S2, D8): one read by id, no cache. Missing or
    // Rejected signs the cookie out, so the request is signed out. Otherwise the principal is rebuilt from the stored user,
    // so an approval or an admin change applies on the next request; the cookie itself isn't re-issued (ShouldRenew stays
    // false).
    private static async Task FollowCurrentAccessAsync(CookieValidatePrincipalContext context)
    {
        var user = Guid.TryParse(context.Principal?.FindFirstValue(SlideWorksClaims.PRESENTER_ID), out var id)
            ? await context.HttpContext.RequestServices.GetRequiredService<IUserAccounts>().FindAsync(id)
            : null;
        if (user == null || user.Access == UserAccess.Rejected)
        {
            context.RejectPrincipal();
            await context.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return;
        }
        context.ReplacePrincipal(SessionPrincipal.For(user, CookieAuthenticationDefaults.AuthenticationScheme));
    }

    private static string KeysDirectory(IConfiguration configuration)
    {
        var dbPath = configuration["SLIDEWORKS_DB_PATH"] ?? "/data/slide-works.db";
        return Path.Combine(Path.GetDirectoryName(Path.GetFullPath(dbPath))!, "slide-works-keys");
    }

    private static Task WriteErrorAsync(HttpResponse response, int status, string error)
    {
        response.StatusCode = status;
        response.ContentType = MediaTypeNames.Application.Json;
        return response.WriteAsJsonAsync(new ErrorResponse(error));
    }
}
