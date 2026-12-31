using System.Globalization;

namespace SlideWorks.LoadTest;

// The command line: --scenario, --url, --code, --voters (--guests), --seconds, --pick, --quick, and --results-timeout (how long a voter
// waits for a tally that includes its answer before it counts as not received). Parse throws ArgumentException with a message
// for the user.
public sealed record LoadOptions(
    Uri Url,
    string Code,
    int Voters,
    double Seconds,
    string Pick,
    double ResultsTimeoutSeconds,
    bool NoResults)
{
    // The presenter (Presenter.cs): the cookie of someone who can present the deck, the deck's id and the poll's 1-based
    // slide. All three or none. With them the harness moves the presentation to the poll slide and probes during the run.
    public string? OwnerCookie { get; init; }

    public string? Deck { get; init; }

    public int Slide { get; init; }

    // The origins voters' hub connections are spread over, round robin: the same app under several addresses, so a run of
    // thousands of voters is not capped by the client machine's ephemeral ports per destination. Defaults to Url.
    public IReadOnlyList<Uri> HubUrls { get; init; } = [];

    // What the guests do (LoadScenario): poll, the default and the run as it always was, or qa.
    public string Scenario { get; init; } = LoadScenario.POLL;

    // qa only: how many questions the harness asks (one per guest of its own) before the run, so the guests have some to
    // upvote. 0 runs against the questions the round already holds.
    public int Questions { get; init; } = DEFAULT_QUESTIONS;

    // The language codes the guests read in (--languages): guest i takes Languages[i mod count]. Empty is the run as it always was.
    public IReadOnlyList<string> Languages { get; init; } = [];

    // poll only: what a question's random values are drawn from, so a run can be repeated. A poll's picks don't use it.
    public int Seed { get; init; } = DEFAULT_SEED;

    // Seconds into the answer window at which the presenter closes the poll, or null to leave it open.
    public double? CloseAt { get; init; }

    // The presenter's screens (PresenterScreens) that receive pollControl, and one more behind a link of this many kbit/s.
    public int Screens { get; init; }

    public int? SlowScreenKbit { get; init; }

    // What the presenter does after the answers are in (PresenterSteps), in order; empty leaves the run as it always was.
    public IReadOnlyList<string> Then { get; init; } = [];

    // How many rounds are answered and then run through Then, with a new round started between them.
    public int Rounds { get; init; } = 1;

    // The file the load host writes its counters to (LOADHOST_STATS), read for each presenter action.
    public string? HostStats { get; init; }

    // Seconds the presenter waits before each of its actions.
    public double SettleSeconds { get; init; } = DEFAULT_SETTLE_SECONDS;

    // poll only: the round has a time limit, and every voter answers in this many seconds before it runs out (--last). It is
    // then the answer window too, so --seconds is refused. Null is the run as it always was.
    public double? Last { get; init; }

    // poll only: the preset of a quick poll the harness starts on --slide before the run, or null to answer the open poll.
    public string? Quick { get; init; }

    // The app's quick poll presets. The tool doesn't reference the app, so they are written again here.
    public static readonly IReadOnlyList<string> QUICK_PRESETS = ["yesNo", "yesNoNotSure", "agree", "rating", "abcd", "number", "cloud", "text"];

    // Those answered with words or a short text, on the slide's response routes.
    public static bool AsksOpen(string? preset) => preset is "cloud" or "text";

    public const double DEFAULT_SETTLE_SECONDS = 2;

    public const int MAX_JOINS_IN_FLIGHT = 50;

    public const int DEFAULT_QUESTIONS = 5;

    public const int DEFAULT_SEED = 1;

    public const string NO_RESULTS = "--no-results";

    public const string USAGE =
        "Usage: SlideWorks.LoadTest --code <join code> [--scenario poll|qa] [--url http://localhost:5510] [--voters 100] [--seconds 10]\n"
        + "                           [--pick random|<n>[,<n>...]] [--seed 1] [--results-timeout 10] [--no-results] [--last <s>]\n"
        + "                           [--quick yesNo|yesNoNotSure|agree|rating|abcd|number|cloud|text]\n"
        + "  --scenario qa has each guest (--guests is --voters) read the questions, upvote three open ones and tap ten reactions, and\n"
        + "  gates the writes' p95, the p95 from an upvote's 200 to the first questionTally that includes it, and errors. [--questions 5]\n"
        + "  is how many questions the harness asks first (0 uses the ones the round has). qa refuses --pick, --owner-cookie, --deck,\n"
        + "  --slide, --close-at, --seed and --quick; poll refuses --questions.\n"
        + "  --quick <preset> starts that quick poll on --slide, a slide with no question of its own, and the voters answer it. It needs\n"
        + "  the presenter's three options and refuses --close-at, --then and --last. A number's results show only once it closes, so\n"
        + "  it needs --no-results. rating, number, cloud and text refuse --pick. The quick poll is closed when the run ends.\n"
        + "  cloud and text need --no-results. A send refused as stale is sent again, and the write time covers every try.\n"
        + "  --last <s> is for a poll or question with a time limit: every voter answers in the last <s> seconds before it runs out,\n"
        + "  and the gate also fails when an answer that arrived in time was refused. Not with --seconds, --close-at or --then.\n"
        + "  --pick takes 0-based option positions; random (the default) picks one option per voter.\n"
        + "  On a question (scales, ranking, points, grid, guess or pin) each voter sends random valid values drawn from --seed; --pick is refused.\n"
        + "  --no-results says tallies are not expected (a run against the stub routes, or a poll whose results are not live): the\n"
        + "  results check is skipped. Without it, a poll whose results are not live is refused and a results p95 of n/a fails the gate.\n"
        + "  [--owner-cookie <cookie> --deck <id> --slide <n> [--close-at <s>]] puts the presenter on the poll slide, probes a\n"
        + "  presenter move, a player's first join and a guest's join during the run, and closes the poll --close-at seconds in.\n"
        + "  [--screens <n>] [--slow-screen <kbit/s>] connect presenter's screens that receive pollControl; the slow one is one\n"
        + "  more, behind a link of that speed. [--then reveal,close,answer] has the presenter do these after the answers are in, and\n"
        + "  times the read every phone then makes. [--settle 2] is the seconds it waits before each. [--rounds <n>] answers and runs --then n times. [--host-stats <file>] adds what\n"
        + "  the load host counted during each action. All six need the presenter's three options; --then refuses --close-at.\n"
        + "  [--hub-urls <url>,<url>...] spreads the voters' hub connections over several origins of the same app.\n"
        + "  [--languages <code>,<code>...] has guest i read in language i mod n: each calls SetLanguage after joining and sends the language as the first path segment of its reads.\n"
        + "  Exit codes: 0 gate passed, 3 gate failed, 1 poll not open or app unreachable, 2 bad option.";

    public static LoadOptions Parse(IReadOnlyList<string> args)
    {
        var values = new Dictionary<string, string>(StringComparer.Ordinal);
        var noResults = args.Contains(NO_RESULTS);
        var pairs = args.Where(a => a != NO_RESULTS).ToList();
        for (var i = 0; i < pairs.Count; i += 2)
        {
            if (pairs[i] == "--languages" && i + 1 >= pairs.Count)
            {
                throw new ArgumentException("--languages must be a comma-separated list of language codes, each given once.");
            }
            if (!pairs[i].StartsWith("--", StringComparison.Ordinal) || i + 1 >= pairs.Count)
            {
                throw new ArgumentException($"Unexpected argument '{pairs[i]}'.");
            }
            values[pairs[i]] = pairs[i + 1];
        }
        var unknown = values.Keys.Except(["--url", "--code", "--voters", "--seconds", "--pick", "--results-timeout", "--scenario", "--guests", "--questions", "--owner-cookie", "--deck", "--slide", "--close-at", "--hub-urls", "--languages", "--seed", "--screens", "--slow-screen", "--then", "--rounds", "--host-stats", "--settle", "--last", "--quick"]).ToList();
        if (unknown.Count > 0)
        {
            throw new ArgumentException($"Unknown option {unknown[0]}.");
        }
        var code = values.GetValueOrDefault("--code");
        if (string.IsNullOrWhiteSpace(code))
        {
            throw new ArgumentException("--code is required.");
        }
        if (!Uri.TryCreate(values.GetValueOrDefault("--url", "http://localhost:5510"), UriKind.Absolute, out var url)
            || (url.Scheme != Uri.UriSchemeHttp && url.Scheme != Uri.UriSchemeHttps))
        {
            throw new ArgumentException("--url must be an absolute http or https URL.");
        }
        var scenario = values.GetValueOrDefault("--scenario", LoadScenario.POLL);
        if (!LoadScenario.Names.Contains(scenario))
        {
            throw new ArgumentException($"--scenario must be {string.Join(" or ", LoadScenario.Names)}.");
        }
        if (values.ContainsKey("--voters") && values.ContainsKey("--guests"))
        {
            throw new ArgumentException("--voters and --guests are the same option: give one.");
        }
        var forScenario = scenario == LoadScenario.QA
            ? new[] { "--pick", "--owner-cookie", "--deck", "--slide", "--close-at", "--seed", "--screens", "--slow-screen", "--then", "--rounds", "--host-stats", "--settle", "--last", "--quick" }
            : ["--questions"];
        var refused = forScenario.FirstOrDefault(values.ContainsKey);
        if (refused != null)
        {
            throw new ArgumentException($"{refused} is not an option of --scenario {scenario}.");
        }
        var notWithLast = new[] { "--seconds", "--close-at", "--then" }.FirstOrDefault(values.ContainsKey);
        if (values.ContainsKey("--last") && notWithLast != null)
        {
            throw new ArgumentException($"--last and {notWithLast} can't go together.");
        }
        var voters = Whole(values, values.ContainsKey("--guests") ? "--guests" : "--voters", 100);
        double? last = values.ContainsKey("--last") ? Positive(values, "--last", 1) : null;
        var seconds = last ?? Positive(values, "--seconds", 10);
        var timeout = Positive(values, "--results-timeout", 10);
        var pick = values.GetValueOrDefault("--pick", "random");
        PickChoice.Validate(pick);
        var owner = values.GetValueOrDefault("--owner-cookie");
        var deck = values.GetValueOrDefault("--deck");
        var hasSlide = values.ContainsKey("--slide");
        if ((owner != null || deck != null || hasSlide) && (owner == null || deck == null || !hasSlide))
        {
            throw new ArgumentException("--owner-cookie, --deck and --slide go together.");
        }
        if (values.ContainsKey("--close-at") && owner == null)
        {
            throw new ArgumentException("--close-at needs --owner-cookie, --deck and --slide.");
        }
        var withPresenter = new[] { "--screens", "--slow-screen", "--then", "--rounds", "--host-stats", "--settle" }.FirstOrDefault(values.ContainsKey);
        if (withPresenter != null && owner == null)
        {
            throw new ArgumentException($"{withPresenter} needs --owner-cookie, --deck and --slide.");
        }
        var quick = values.GetValueOrDefault("--quick");
        if (quick != null && !QUICK_PRESETS.Contains(quick))
        {
            throw new ArgumentException($"--quick must be one of {string.Join(", ", QUICK_PRESETS)}.");
        }
        if (quick != null && owner == null)
        {
            throw new ArgumentException("--quick needs --owner-cookie, --deck and --slide.");
        }
        // Closing and the steps after it are a slide poll's routes, and a quick poll has no time limit.
        var notWithQuick = new[] { "--close-at", "--then", "--last" }.FirstOrDefault(values.ContainsKey);
        if (quick != null && notWithQuick != null)
        {
            throw new ArgumentException($"--quick and {notWithQuick} can't go together.");
        }
        if (quick != null)
        {
            CheckQuick(quick, pick, noResults);
        }
        var then = values.TryGetValue("--then", out var actions) ? ParseThen(actions) : [];
        if (then.Count > 0 && values.ContainsKey("--close-at"))
        {
            throw new ArgumentException("--then and --close-at can't go together: --then closes after the answers are in.");
        }
        var rounds = Whole(values, "--rounds", 1);
        if (rounds > 1 && !then.Contains(PresenterSteps.CLOSE))
        {
            throw new ArgumentException("--rounds needs --then with close: a new round starts only after a closed one.");
        }
        return new LoadOptions(url, code.Trim(), voters, seconds, pick, timeout, noResults)
        {
            OwnerCookie = owner,
            Last = last,
            Quick = quick,
            Deck = deck,
            Scenario = scenario,
            Seed = values.ContainsKey("--seed") ? Count(values, "--seed") : DEFAULT_SEED,
            Questions = values.ContainsKey("--questions") ? Count(values, "--questions") : DEFAULT_QUESTIONS,
            Slide = hasSlide ? Whole(values, "--slide", 1) : 0,
            CloseAt = values.ContainsKey("--close-at") ? Positive(values, "--close-at", 1) : null,
            HubUrls = values.TryGetValue("--hub-urls", out var hubUrls)
                ? hubUrls.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(Origin).ToList()
                : [url],
            Languages = values.TryGetValue("--languages", out var languages) ? ParseLanguages(languages) : [],
            Screens = values.ContainsKey("--screens") ? Count(values, "--screens") : 0,
            SlowScreenKbit = values.ContainsKey("--slow-screen") ? Whole(values, "--slow-screen", 1) : null,
            Then = then,
            Rounds = rounds,
            HostStats = values.GetValueOrDefault("--host-stats"),
            SettleSeconds = values.ContainsKey("--settle") ? ZeroOrMore(values, "--settle") : DEFAULT_SETTLE_SECONDS,
        };
    }

    // What the app or the run would refuse only after the quick poll had started.
    private static void CheckQuick(string quick, string pick, bool noResults)
    {
        if (quick == "number" && !noResults)
        {
            throw new ArgumentException($"--quick number needs {NO_RESULTS}: its results show only once it closes.");
        }
        if (AsksOpen(quick) && !noResults)
        {
            throw new ArgumentException($"--quick {quick} needs {NO_RESULTS}: the voters don't time its events.");
        }
        if (pick == PickChoice.RANDOM)
        {
            return;
        }
        var options = quick switch
        {
            "yesNo" => 2,
            "yesNoNotSure" => 3,
            "abcd" => 4,
            "agree" => 5,
            _ => throw new ArgumentException($"--pick and --quick {quick} can't go together: it is answered with random values (--seed)."),
        };
        // A quick poll is pick one.
        var picks = PickChoice.For(pick, options);
        if (picks.Count != 1 || picks[0] >= options)
        {
            throw new ArgumentException($"--quick {quick} takes one --pick from 0 to {options - 1}.");
        }
    }

    private static List<string> ParseThen(string text)
    {
        var actions = text.Split(',', StringSplitOptions.TrimEntries).ToList();
        return actions.All(PresenterSteps.Actions.Contains) && actions.Distinct(StringComparer.Ordinal).Count() == actions.Count
            ? actions
            : throw new ArgumentException($"--then must be a comma-separated list of {string.Join(", ", PresenterSteps.Actions)}, each given once.");
    }

    private static List<string> ParseLanguages(string text)
    {
        var codes = text.Split(',', StringSplitOptions.TrimEntries).ToList();
        return codes.Any(string.IsNullOrEmpty) || codes.Distinct(StringComparer.Ordinal).Count() != codes.Count
            ? throw new ArgumentException("--languages must be a comma-separated list of language codes, each given once.")
            : codes;
    }

    private static Uri Origin(string text) =>
        Uri.TryCreate(text, UriKind.Absolute, out var url) && (url.Scheme == Uri.UriSchemeHttp || url.Scheme == Uri.UriSchemeHttps)
            ? url
            : throw new ArgumentException($"--hub-urls: '{text}' is not an absolute http or https URL.");

    private static int Whole(Dictionary<string, string> values, string name, int fallback)
    {
        if (!values.TryGetValue(name, out var text))
        {
            return fallback;
        }
        return int.TryParse(text, CultureInfo.InvariantCulture, out var value) && value > 0
            ? value
            : throw new ArgumentException($"{name} must be a whole number above zero.");
    }

    private static int Count(Dictionary<string, string> values, string name) =>
        int.TryParse(values[name], CultureInfo.InvariantCulture, out var value) && value >= 0
            ? value
            : throw new ArgumentException($"{name} must be a whole number, zero or more.");

    private static double ZeroOrMore(Dictionary<string, string> values, string name) =>
        double.TryParse(values[name], CultureInfo.InvariantCulture, out var value) && value >= 0 && double.IsFinite(value)
            ? value
            : throw new ArgumentException($"{name} must be a number, zero or more.");

    private static double Positive(Dictionary<string, string> values, string name, double fallback)
    {
        if (!values.TryGetValue(name, out var text))
        {
            return fallback;
        }
        return double.TryParse(text, CultureInfo.InvariantCulture, out var value) && value > 0 && double.IsFinite(value)
            ? value
            : throw new ArgumentException($"{name} must be a number above zero.");
    }
}
