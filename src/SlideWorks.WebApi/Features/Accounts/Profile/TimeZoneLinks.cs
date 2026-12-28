namespace SlideWorks.WebApi.Features.Accounts.Profile;

// The time zone database's links: the other names one zone goes by, such as Asia/Calcutta for Asia/Kolkata. .NET lists the
// zones without their older names and has no API for the links, so they are read, once, from the "L <zone> <other name>"
// lines of tzdata.zi, which the runtime image and Linux distributions ship. Without that file there are no links.
public static class TimeZoneLinks
{
    private const string FILE = "/usr/share/zoneinfo/tzdata.zi";

    private static readonly Lazy<IReadOnlyDictionary<string, string>> _zoneByName = new(Read);

    // Every name of the zone this is a name of, the zone's own first. Only the name itself when nothing links it.
    public static IReadOnlyList<string> NamesOf(string name)
    {
        var zone = _zoneByName.Value.GetValueOrDefault(name, name);
        return [zone, .. _zoneByName.Value.Where(link => link.Value == zone).Select(link => link.Key).Order(StringComparer.Ordinal)];
    }

    private static Dictionary<string, string> Read()
        => File.Exists(FILE)
            ? File.ReadLines(FILE)
                .Select(line => line.Split(' '))
                .Where(parts => parts is ["L", _, _])
                .ToDictionary(parts => parts[2], parts => parts[1], StringComparer.Ordinal)
            : new Dictionary<string, string>(StringComparer.Ordinal);
}
