namespace SlideWorks.Core.TranslationEngine;

// A language pair without a direction (SW-943 K4, D2): A is the smaller code by ordinal compare, so th → en and en → th
// have the same key. ToString is "{A}-{B}", the metrics' pair tag (K6).
public readonly record struct PairKey
{
    private PairKey(string a, string b)
    {
        A = a;
        B = b;
    }

    public string A { get; }

    public string B { get; }

    public static PairKey Of(string first, string second) =>
        string.CompareOrdinal(first, second) <= 0 ? new PairKey(first, second) : new PairKey(second, first);

    public override string ToString() => $"{A}-{B}";
}
