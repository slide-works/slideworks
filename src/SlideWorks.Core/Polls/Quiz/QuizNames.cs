using System.Globalization;
using System.Text;
using SlideWorks.Core.OpenResponses;

namespace SlideWorks.Core.Polls.Quiz;

// What a quiz name may be (SW-11 C8). Taken names, and names the presenter took from a person, are the caller's to
// check, by key.
public static class QuizNames
{
    public const int MAX_ELEMENTS = 20;

    public const int MAX_LENGTH = 80;

    public const string REQUIRED = "name_required";

    public const string TOO_LONG = "name_too_long";

    public const string REFUSED = "name_refused";

    private const int TEXT_SELECTOR = 0xFE0E;

    private const int EMOJI_SELECTOR = 0xFE0F;

    private const int NON_JOINER = 0x200C;

    private const int JOINER = 0x200D;

    private const int BLACK_FLAG = 0x1F3F4;

    private const int MAX_MARKS = 4;

    // The tags that make a black flag the flag of England, Scotland or Wales, each with the tag that ends them.
    private static readonly string[] _nationTags = [.. new[] { "gbeng", "gbsct", "gbwls" }.Select(TagsOf)];

    public static QuizNameCheck Check(string name)
    {
        var clean = Clean(name);
        var key = KeyOf(clean);
        // A name of marks, punctuation or spaces alone would show as nothing, or nearly. Read from the name as shown, since
        // NFKC turns some emoji into plain punctuation.
        if (key.Length == 0 || !clean.EnumerateRunes().Any(IsVisible))
        {
            return new QuizNameCheck.Refused(REQUIRED);
        }

        if (!Fits(clean))
        {
            return new QuizNameCheck.Refused(TOO_LONG);
        }

        return IsRude(key)
            ? new QuizNameCheck.Refused(REFUSED)
            : new QuizNameCheck.Accepted(clean, key);
    }

    // A name's identity: nothing invisible, NFKC, lower case.
    public static string KeyOf(string name) =>
        OpenTextRules.Collapse(Visible(Visible(name).Normalize(NormalizationForm.FormKC))).ToLowerInvariant();

    // The name with the first number from 2 that makes its key free, cut so that the result still passes Check. name is
    // one that Check accepted.
    public static string NextFree(string name, IReadOnlySet<string> takenKeys)
    {
        var number = 2;
        var candidate = Numbered(name, number);
        while (takenKeys.Contains(KeyOf(candidate)))
        {
            candidate = Numbered(name, ++number);
        }

        return candidate;
    }

    private static string Numbered(string name, int value)
    {
        var number = value.ToString(CultureInfo.InvariantCulture);
        var stem = name;
        var candidate = Clean($"{stem} {number}");
        // A cut can leave a listed word, so cut on. Each turn shortens the stem, and the number alone always passes.
        while (stem.Length > 0 && (!Fits(candidate) || IsRude(KeyOf(candidate))))
        {
            var starts = StringInfo.ParseCombiningCharacters(stem);
            stem = stem[..starts[^1]].TrimEnd();
            // Cleaned, since a cut can leave a joiner with nothing after it.
            candidate = stem.Length == 0 ? number : Clean($"{stem} {number}");
        }

        return candidate;
    }

    private static bool Fits(string name) =>
        name.Length <= MAX_LENGTH && new StringInfo(name).LengthInTextElements <= MAX_ELEMENTS;

    // Trimmed, spaces collapsed, control and invisible characters removed. A joiner or an emoji selector stays where it
    // has something to act on, since emoji and some scripts need it; the key never has one.
    private static string Clean(string name)
    {
        var runes = Legible(name).ToList();
        var clean = new StringBuilder(name.Length);
        var afterVisible = false;
        var afterKeptSelector = false;
        for (var index = 0; index < runes.Count; index++)
        {
            var rune = runes[index];
            if (IsSelector(rune))
            {
                afterKeptSelector = afterVisible;
                if (afterVisible)
                {
                    clean.Append(rune.ToString());
                }

                afterVisible = false;
            }
            else if (IsJoiner(rune))
            {
                if ((afterVisible || afterKeptSelector) && index + 1 < runes.Count && IsSolid(runes[index + 1]))
                {
                    clean.Append(rune.ToString());
                }

                afterVisible = false;
                afterKeptSelector = false;
            }
            else
            {
                clean.Append(rune.ToString());
                afterVisible = IsSolid(rune);
                afterKeptSelector = false;
            }
        }

        return OpenTextRules.Collapse(clean.ToString());
    }

    private static string Visible(string text) =>
        string.Concat(Legible(text).Where(rune => !IsSelector(rune) && !IsJoiner(rune)));

    // Whitespace as a plain space, without the characters that draw nothing and without the combining marks past MAX_MARKS
    // on one character; joiners and emoji selectors are still in, and so are a nation's flag's tags after the black flag.
    private static IEnumerable<Rune> Legible(string text)
    {
        var index = 0;
        var tags = 0;
        var marks = 0;
        foreach (var read in text.EnumerateRunes())
        {
            index += read.Utf16SequenceLength;
            var rune = Rune.IsWhiteSpace(read) ? new Rune(' ') : read;
            var isTag = tags > 0;
            if (isTag)
            {
                tags -= read.Utf16SequenceLength;
            }
            else if (rune.Value == BLACK_FLAG)
            {
                tags = _nationTags.FirstOrDefault(nation => string.CompareOrdinal(text, index, nation, 0, nation.Length) == 0)?.Length ?? 0;
            }

            if (!isTag && !IsJoiner(rune) && !IsSelector(rune))
            {
                if (IsInvisible(rune))
                {
                    continue;
                }

                marks = IsMark(rune) ? marks + 1 : 0;
                if (marks > MAX_MARKS)
                {
                    continue;
                }
            }

            yield return rune;
        }
    }

    private static string TagsOf(string region) =>
        string.Concat(region.Select(letter => char.ConvertFromUtf32(0xE0000 + letter))) + char.ConvertFromUtf32(0xE007F);

    private static bool IsMark(Rune rune) => Rune.GetUnicodeCategory(rune)
        is UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark or UnicodeCategory.EnclosingMark;

    // A letter, a digit, a symbol or an emoji. Three emoji are punctuation to Unicode, and the newest are not yet assigned
    // in the runtime's tables.
    private static bool IsVisible(Rune rune) => Rune.GetUnicodeCategory(rune) switch
    {
        UnicodeCategory.UppercaseLetter or UnicodeCategory.LowercaseLetter or UnicodeCategory.TitlecaseLetter
            or UnicodeCategory.ModifierLetter or UnicodeCategory.OtherLetter => true,
        UnicodeCategory.DecimalDigitNumber or UnicodeCategory.LetterNumber or UnicodeCategory.OtherNumber => true,
        UnicodeCategory.MathSymbol or UnicodeCategory.CurrencySymbol or UnicodeCategory.ModifierSymbol
            or UnicodeCategory.OtherSymbol => true,
        UnicodeCategory.OtherNotAssigned => rune.Value is >= 0x1F000 and <= 0x1FAFF,
        _ => rune.Value is 0x203C or 0x2049 or 0x3030,
    };

    private static bool IsSolid(Rune rune) => rune.Value != ' ' && !IsJoiner(rune) && !IsSelector(rune);

    private static bool IsJoiner(Rune rune) => rune.Value is NON_JOINER or JOINER;

    private static bool IsSelector(Rune rune) => rune.Value is TEXT_SELECTOR or EMOJI_SELECTOR;

    // Control, format and private-use characters, the rest of Unicode's Default_Ignorable_Code_Point list (some of it
    // unassigned), the blank Braille pattern, noncharacters, and U+FFFD, which is also what an unpaired surrogate reads
    // as.
    private static bool IsInvisible(Rune rune)
    {
        var category = Rune.GetUnicodeCategory(rune);
        return category is UnicodeCategory.Control or UnicodeCategory.Format or UnicodeCategory.PrivateUse
            || rune.Value is 0x034F or 0x115F or 0x1160 or 0x17B4 or 0x17B5 or 0x2065 or 0x2800 or 0x3164 or 0xFFA0 or 0xFFFD
            || rune.Value is >= 0xFFF0 and <= 0xFFF8
            || rune.Value is >= 0x180B and <= 0x180F
            || rune.Value is >= 0xFE00 and <= 0xFE0F
            || rune.Value is >= 0xFDD0 and <= 0xFDEF
            || rune.Value is >= 0xE0000 and <= 0xE0FFF
            || (rune.Value & 0xFFFE) == 0xFFFE;
    }

    // Whether a whole word of the key is on the list, read as typed or with digits and signs as letters, and with
    // repeated letters made fewer. Brackets part words, as spaces do.
    private static bool IsRude(string key)
    {
        var breaks = key.Where(c => c == ' ' || char.GetUnicodeCategory(c)
            is UnicodeCategory.OpenPunctuation or UnicodeCategory.ClosePunctuation).Distinct().ToArray();
        return key.Split(breaks, StringSplitOptions.RemoveEmptyEntries)
            .SelectMany(Endings)
            .SelectMany(word => new[] { word, AsLetters(word, 'i'), AsLetters(word, 'l') })
            .Select(Trimmed)
            .SelectMany(Shortened)
            .Any(ProfanityList.Contains);
    }

    // The word, and the word with its last signs dropped one at a time: the "!" of "sh1t!" ends it and is not a letter,
    // while the "$" of "pis$" is one. A sign at the start is kept, as in "$hit".
    private static IEnumerable<string> Endings(string word)
    {
        var length = word.Length;
        yield return word;
        while (length > 0 && !char.IsLetterOrDigit(word[length - 1]))
        {
            yield return word[..--length];
        }
    }

    private static string Trimmed(string word) => word.Trim([.. word.Where(c => !char.IsLetterOrDigit(c)).Distinct()]);

    private static string AsLetters(string word, char one) =>
        string.Concat(word.Select(c => c switch
        {
            '0' => 'o',
            '1' or '!' or '|' => one,
            '3' => 'e',
            '4' or '@' => 'a',
            '5' or '$' => 's',
            '7' => 't',
            '8' => 'b',
            _ => c,
        }));

    // The word as it is, and every way to read it as a shorter one: each run of a letter cut to one, except at most two
    // runs that keep a double. A listed word has no run longer than two and no more than two such runs, so this finds
    // it however far its letters are drawn out, and never by taking away one of its own double letters.
    private static IEnumerable<string> Shortened(string word)
    {
        var runs = new List<(char Letter, int Length)>();
        foreach (var letter in word)
        {
            if (runs.Count > 0 && runs[^1].Letter == letter)
            {
                runs[^1] = (letter, runs[^1].Length + 1);
            }
            else
            {
                runs.Add((letter, 1));
            }
        }

        var doubles = Enumerable.Range(0, runs.Count).Where(run => runs[run].Length > 1).ToList();
        yield return word;
        yield return Spelled(runs, -1, -1);
        foreach (var first in doubles)
        {
            foreach (var second in doubles.Where(second => second >= first))
            {
                yield return Spelled(runs, first, second);
            }
        }
    }

    // One letter for each run, two for the runs at first and second.
    private static string Spelled(List<(char Letter, int Length)> runs, int first, int second) =>
        string.Concat(runs.Select((run, index) => new string(run.Letter, index == first || index == second ? 2 : 1)));
}
