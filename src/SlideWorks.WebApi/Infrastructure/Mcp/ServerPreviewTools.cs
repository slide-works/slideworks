using Agoda.IoC.Core;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Images.Mcp;
using SlideWorks.WebApi.Features.Pages.Mcp;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Features.Previews.Mcp;
using SlideWorks.WebApi.Features.Render.Mcp;

namespace SlideWorks.WebApi.Infrastructure.Mcp;

// With server previews on, try_page, image_guide and preview_deck are other tools under the same names: they draw on the
// server and take more arguments. With it off the attributed tools stay as they are. McpSetup runs Apply on every
// request's options, before McpToolSchemaTightening, so the replacements are made once per app, under a lock.
[RegisterSingleton]
public sealed class ServerPreviewTools(ServerPreviews previews, IServiceProvider services)
{
    private readonly Lock _gate = new();

    private IReadOnlyList<McpServerTool>? _tools;

    public void Apply(McpServerPrimitiveCollection<McpServerTool> tools)
    {
        if (!previews.On)
        {
            return;
        }

        lock (_gate)
        {
            _tools ??=
            [
                Create(TryPageDrawTool.TryPage, "try_page", readOnly: false),
                Create(ImageGuideDrawTool.ImageGuide, ImageGuideTool.TOOL, readOnly: false),
                Create(PreviewDeckDrawTool.PreviewDeck, "preview_deck", readOnly: true),
            ];
            foreach (var tool in _tools)
            {
                var name = tool.ProtocolTool.Name;
                if (!tools.TryGetPrimitive(name, out var listed))
                {
                    throw new InvalidOperationException($"No tool {name} to replace.");
                }
                tools.Remove(listed);
                tools.Add(tool);
            }
        }
    }

    // Services lets the SDK tell a service parameter from an argument; without it a service shows up in the schema.
    private McpServerTool Create(Delegate method, string name, bool readOnly)
        => McpServerTool.Create(method, new McpServerToolCreateOptions { Name = name, ReadOnly = readOnly, Services = services });
}
