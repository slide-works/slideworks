using System.Text.RegularExpressions;
using static Microsoft.Playwright.Assertions;

namespace SlideWorks.AcceptanceTests.Pages;

// The presenter's phone dialog (the Phone tool opens it): sign in on the phone first, then a QR code that signs the app in,
// minted only when Show code is clicked (L6, D39). The QR's URL is also in the DOM, inside the QR's element.
public sealed partial class PhoneDialog(IPage page)
{
    public ILocator Root => page.GetByTestId("phone-connect");

    // "On your phone, sign in to SlideWorks with the app or at {host}/remote…"
    public ILocator SignInStep => page.GetByTestId("captions-phone-sign-in");

    // Shows a code, or a new one once the last has expired.
    public ILocator ShowCode => page.GetByTestId("captions-phone-show-code");

    // The QR and the URL it holds; only there while a code is shown.
    public ILocator Qr => page.GetByTestId("captions-phone-qr");

    public ILocator RemoteUrl => page.GetByTestId("phone-connect-url");

    public ILocator Chips => page.GetByTestId("phone-connect-chip");

    public ILocator Close => page.GetByTestId("phone-connect-close");

    // Waits until the dialog is open.
    public async Task IsOpenAsync() => await Expect(Root).ToBeVisibleAsync();

    // Clicks Show code and returns the URL the QR holds, read from the DOM.
    public async Task<string> ShowCodeAsync()
    {
        await ShowCode.ClickAsync();
        await Expect(Qr).ToBeVisibleAsync();
        var text = await Qr.TextContentAsync() ?? "";
        return PairUrl().Match(text).Value;
    }

    [GeneratedRegex(@"https?://[^\s#]+/app/pair#code=[A-Za-z0-9_-]+")]
    private static partial Regex PairUrl();
}
