using System.Security.Cryptography;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.DataProtection;
using SlideWorks.WebApi.Features.Pages.Files;

namespace SlideWorks.WebApi.Features.Join;

// The sw_files_<code> cookie (SW-569 C11): who this phone has been for the code's deck, so its files stay with it after
// sw_guest has gone. It holds the deck id and up to three guest ids, protected, so it is not a guest id and nothing but the
// files' routes can read anything from it. This is its only reader and writer. One instance answers one request: the cookie
// is written as the answer starts, so a guest id minted after Keep still gets in.
[RegisterPerRequest]
public sealed class FilesCookie(IDataProtectionProvider protection)
{
    public const string PREFIX = "sw_files_";
    public const int MAX_GUESTS = 3;
    public const int MAX_SEATED = 2;
    public static readonly TimeSpan LIFETIME = TimeSpan.FromDays(10);

    private const string PURPOSE = "guest-files";
    private const char SEPARATOR = ' ';

    private Kept? _kept;

    // The guest ids the request's cookie holds for this deck. One that is missing, can't be read or is another deck's is none.
    public IReadOnlyList<string> Read(HttpRequest request, string code, string deckId)
    {
        if (!request.Cookies.TryGetValue(PREFIX + code, out var value))
        {
            return [];
        }
        try
        {
            var parts = Protector().Unprotect(value).Split(SEPARATOR);
            return parts[0] == deckId ? parts[1..] : [];
        }
        catch (CryptographicException)
        {
            return [];
        }
    }

    // Sets the cookie on this answer. seated are the ids with a seat in one of the deck's sessions, the latest session first;
    // guests are all the ids the phone shows, the one it has now first. At most MAX_SEATED seated ids lead, as only the open
    // session and the latest ended one can give files; the id the phone has now follows, so its next seat isn't lost.
    public void Keep(HttpResponse response, string code, string deckId, IReadOnlyList<string> seated, IReadOnlyList<string> guests)
    {
        IReadOnlyList<string> first = [.. seated.Take(MAX_SEATED)];
        _kept = new Kept(code, deckId, first, [.. guests.Except(first)]);
        response.OnStarting(() =>
        {
            Write(response);
            return Task.CompletedTask;
        });
    }

    // A guest id minted for this answer: it goes right after the seated ids. Nothing happens when none are kept.
    public void Add(string guestId) => _kept?.Others.Insert(0, guestId);

    private void Write(HttpResponse response)
    {
        var kept = _kept!;
        var guests = kept.Seated.Concat(kept.Others).Take(MAX_GUESTS).ToList();
        if (guests.Count == 0)
        {
            return;
        }
        var cookie = new CookieBuilder
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Lax,
            // Secure on https, which PublicOriginMiddleware takes from the public URL; a plain-http local run still gets it.
            SecurePolicy = CookieSecurePolicy.SameAsRequest,
            Path = "/",
            MaxAge = LIFETIME,
            IsEssential = true,
        };
        var value = Protector().Protect(string.Join(SEPARATOR, [kept.DeckId, .. guests]));
        response.Cookies.Append(PREFIX + kept.Code, value, cookie.Build(response.HttpContext));
        response.Headers.CacheControl = PageFileResult.CACHE_CONTROL;
    }

    private IDataProtector Protector() => protection.CreateProtector(PURPOSE);

    private sealed record Kept(string Code, string DeckId, IReadOnlyList<string> Seated, List<string> Others);
}
