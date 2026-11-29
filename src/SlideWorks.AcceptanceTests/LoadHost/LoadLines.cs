namespace SlideWorks.LoadHost;

// The seeded deck's lines in the languages the load host knows (th, ja, es), keyed by slot path: slide 1 is the quote, slide 2
// the poll. The attribution is a person's name and stays as it is.
public static class LoadLines
{
    public static readonly IReadOnlyList<string> Codes = ["th", "ja", "es"];

    public static IReadOnlyDictionary<int, IReadOnlyDictionary<string, string>> For(string code, string attribution) => code switch
    {
        "th" => Of(attribution, "ชุดงานเล็กส่งได้เร็วกว่า", "คำขอรวมโค้ดครั้งล่าสุดของคุณใหญ่แค่ไหน?", "ไม่ถึง 50 บรรทัด", "50 ถึง 200 บรรทัด", "เกิน 200 บรรทัด", "จำไม่ได้"),
        "ja" => Of(attribution, "小さなバッチは早く出荷できる", "最後のマージリクエストの大きさは?", "50行未満", "50〜200行", "200行超", "覚えていない"),
        "es" => Of(attribution, "Los lotes pequeños se entregan antes", "¿Qué tamaño tuvo tu última solicitud de fusión?", "Menos de 50 líneas", "De 50 a 200 líneas", "Más de 200 líneas", "No me acuerdo"),
        _ => throw new InvalidOperationException($"LOADHOST_LANGUAGES: the load host has no lines for {code}; use th, ja or es."),
    };

    private static Dictionary<int, IReadOnlyDictionary<string, string>> Of(string attribution, string quote, string question, params string[] options) => new()
    {
        [1] = new Dictionary<string, string> { ["/quote"] = quote, ["/attribution"] = attribution },
        [LoadSeed.POLL_SLIDE] = new Dictionary<string, string>(options.Select((text, i) => KeyValuePair.Create($"/options/{i}", text))) { ["/question"] = question },
    };
}
