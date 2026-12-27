namespace SlideWorks.Core.Polls.Quiz;

// The names offered to a guest: an adjective and an animal, English in every language (SW-11 D20).
public static class QuizSuggestions
{
    public const int TRIES = 50;

    public static IReadOnlyList<string> Adjectives { get; } =
    [
        "Agile", "Bright", "Brave", "Breezy", "Bubbly", "Calm", "Careful", "Cheerful", "Clever", "Cosy",
        "Curious", "Daring", "Dapper", "Eager", "Earnest", "Fair", "Friendly", "Gentle", "Gleeful", "Glad",
        "Graceful", "Grand", "Happy", "Hardy", "Helpful", "Honest", "Hopeful", "Humble", "Jaunty", "Jolly",
        "Joyful", "Keen", "Kind", "Lively", "Loyal", "Lucky", "Mellow", "Merry", "Mighty", "Modest", "Nifty",
        "Nimble", "Noble", "Patient", "Peppy", "Perky", "Plucky", "Polite", "Proud", "Quick", "Quiet",
        "Ready", "Snappy", "Sunny", "Swift", "Tidy", "Trusty", "Upbeat", "Witty", "Zesty",
    ];

    public static IReadOnlyList<string> Animals { get; } =
    [
        "Alpaca", "Antelope", "Badger", "Bison", "Bobcat", "Caribou", "Chameleon", "Cheetah", "Dolphin",
        "Elephant", "Falcon", "Ferret", "Finch", "Flamingo", "Fox", "Gazelle", "Gecko", "Giraffe", "Hedgehog",
        "Heron", "Ibex", "Jaguar", "Kestrel", "Kingfisher", "Koala", "Lemur", "Lynx", "Marmot", "Meerkat",
        "Narwhal", "Ocelot", "Octopus", "Okapi", "Orca", "Otter", "Owl", "Panda", "Panther", "Pelican",
        "Penguin", "Puffin", "Quokka", "Rabbit", "Raccoon", "Raven", "Robin", "Salamander", "Seal", "Sparrow",
        "Squirrel", "Starling", "Stingray", "Swan", "Tapir", "Tiger", "Toucan", "Turtle", "Walrus", "Wombat",
        "Yak",
    ];

    // A pair whose key is free, and after TRIES taken pairs the last one with a number. pick(n) gives a number from 0 to
    // n - 1, such as RandomNumberGenerator.GetInt32.
    public static string Next(Func<int, int> pick, IReadOnlySet<string> takenKeys)
    {
        var name = Pair(pick);
        for (var tried = 1; tried < TRIES && takenKeys.Contains(QuizNames.KeyOf(name)); tried++)
        {
            name = Pair(pick);
        }

        return takenKeys.Contains(QuizNames.KeyOf(name)) ? QuizNames.NextFree(name, takenKeys) : name;
    }

    private static string Pair(Func<int, int> pick) => $"{Adjectives[pick(Adjectives.Count)]} {Animals[pick(Animals.Count)]}";
}
