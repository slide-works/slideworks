using System.Reflection;

namespace SlideWorks.WebApi.Features.Playbooks.Views;

// The playbook screen samples of src/contracts/screens, which SlideWorks.WebApi.csproj embeds for the stub services: a
// change to a sample file changes what its stub answers.
// TODO: goes, with its csproj lines, when the real services replace the stubs.
public static class PlaybookSamples
{
    public const string LIST = "playbooks.json";
    public const string EDITOR = "playbook-editor.json";
    public const string SHARING = "playbook-sharing.json";
    public const string PUBLIC = "playbook-public.json";

    // A sample as its view record, read the way the wire is written.
    public static T Read<T>(string file)
    {
        var resource = "SlideWorks.WebApi.Features.Playbooks.Samples." + file;
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException($"{resource} is not embedded in the WebApi assembly.");
        using var reader = new StreamReader(stream);
        return Templates.Views.TemplateViewJson.Read<T>(reader.ReadToEnd());
    }
}
