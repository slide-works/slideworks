using System.Net;
using System.Net.Mail;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace SlideWorks.UnitTest.DirectorySync;

// SlideWorks' local listener as contracts C2, C3 and C5 describe it, refusals included, with its groups in memory.
public sealed class ScimStandIn : IDisposable
{
    private const string BASE_PATH = "/scim/v2";

    private readonly HttpListener _listener = new();
    private readonly Lock _lock = new();
    private readonly SortedDictionary<string, StandInGroup> _groups = new(StringComparer.Ordinal);
    private readonly List<StandInRequest> _requests = [];
    private readonly TaskCompletionSource _asked = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _released = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _nextId;
    private int _writes;

    public ScimStandIn()
    {
        var port = FreePort();
        Url = $"http://127.0.0.1:{port}{BASE_PATH}";
        Port = port;
        _listener.Prefixes.Add($"http://127.0.0.1:{port}/");
        _listener.Start();
        _ = Task.Run(ServeAsync);
    }

    public string Url { get; }

    public int Port { get; }

    // The largest page it answers, whatever count asks for.
    public int PageCap { get; init; } = 500;

    // The write (1 is the first) that answers 500.
    public int? FailingWrite { get; init; }

    public int ListStatus { get; init; } = 200;

    public int ReportStatus { get; init; } = 204;

    // Holds every answer until it is disposed.
    public bool Holding { get; init; }

    public Task Asked => _asked.Task;

    public IReadOnlyList<StandInGroup> Groups
    {
        get
        {
            lock (_lock)
            {
                return [.. _groups.Values];
            }
        }
    }

    public IReadOnlyList<StandInRequest> Requests
    {
        get
        {
            lock (_lock)
            {
                return [.. _requests];
            }
        }
    }

    public IReadOnlyList<StandInRequest> Writes
        => [.. Requests.Where(r => r.Method != "GET" && !r.PathAndQuery.EndsWith("/SyncRuns", StringComparison.Ordinal))];

    public JsonNode Report
        => JsonNode.Parse(Requests.Single(r => r.PathAndQuery.EndsWith("/SyncRuns", StringComparison.Ordinal)).Body)!;

    public void Seed(string externalId, string name, params string[] members)
    {
        lock (_lock)
        {
            Store(NewId(), externalId, name, members.Select(m => m.ToLowerInvariant()));
        }
    }

    public void ForgetRequests()
    {
        lock (_lock)
        {
            _requests.Clear();
        }
    }

    public StandInGroup Group(string externalId) => Groups.Single(g => g.ExternalId == externalId);

    public void Dispose()
    {
        _released.TrySetResult();
        _listener.Close();
    }

    private static int FreePort()
    {
        using var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        return ((IPEndPoint)probe.LocalEndpoint).Port;
    }

    private async Task ServeAsync()
    {
        while (_listener.IsListening)
        {
            HttpListenerContext context;
            try
            {
                context = await _listener.GetContextAsync();
            }
            catch (Exception e) when (e is HttpListenerException or ObjectDisposedException or InvalidOperationException)
            {
                return;
            }
            await AnswerAsync(context);
        }
    }

    private async Task AnswerAsync(HttpListenerContext context)
    {
        var request = context.Request;
        using var reader = new StreamReader(request.InputStream, Encoding.UTF8);
        var body = await reader.ReadToEndAsync();
        lock (_lock)
        {
            _requests.Add(new StandInRequest(request.HttpMethod, request.Url!.PathAndQuery, body));
        }
        _asked.TrySetResult();
        if (Holding)
        {
            await _released.Task;
            return;
        }

        StandInAnswer answer;
        lock (_lock)
        {
            answer = Route(request, body);
        }
        context.Response.StatusCode = answer.Status;
        if (answer.Body != null)
        {
            context.Response.ContentType = "application/scim+json";
            var bytes = Encoding.UTF8.GetBytes(answer.Body.ToJsonString());
            await context.Response.OutputStream.WriteAsync(bytes);
        }
        context.Response.Close();
    }

    private StandInAnswer Route(HttpListenerRequest request, string body)
    {
        if (request.Headers["Origin"] != null)
        {
            return Refuse(403);
        }
        var path = request.Url!.AbsolutePath;
        var method = request.HttpMethod;
        if (method == "GET")
        {
            return path == $"{BASE_PATH}/Groups" ? List(request) : Refuse(404);
        }
        var mediaType = request.ContentType?.Split(';')[0].Trim();
        if (method != "DELETE" && mediaType is not ("application/scim+json" or "application/json"))
        {
            return Refuse(415);
        }
        if (method == "POST" && path == $"{BASE_PATH}/SyncRuns")
        {
            return ReportStatus == 204 ? new StandInAnswer(204) : Refuse(ReportStatus);
        }
        _writes++;
        if (_writes == FailingWrite)
        {
            return Refuse(500);
        }
        if (method == "POST" && path == $"{BASE_PATH}/Groups")
        {
            return Create(body);
        }
        if (!path.StartsWith($"{BASE_PATH}/Groups/", StringComparison.Ordinal)
            || !_groups.TryGetValue(path[(BASE_PATH.Length + "/Groups/".Length)..], out var group))
        {
            return Refuse(404);
        }
        if (method == "PUT")
        {
            return Replace(group, body);
        }
        if (method == "DELETE")
        {
            _groups.Remove(group.Id);
            return new StandInAnswer(204);
        }
        return Refuse(404);
    }

    private StandInAnswer List(HttpListenerRequest request)
    {
        if (ListStatus != 200)
        {
            return Refuse(ListStatus);
        }
        var startIndex = int.TryParse(request.QueryString["startIndex"], out var s) ? Math.Max(s, 1) : 1;
        var count = int.TryParse(request.QueryString["count"], out var c) ? c : 100;
        var page = _groups.Values.Skip(startIndex - 1).Take(Math.Min(count, PageCap)).ToList();
        return new StandInAnswer(200, new JsonObject
        {
            ["schemas"] = new JsonArray("urn:ietf:params:scim:api:messages:2.0:ListResponse"),
            ["totalResults"] = _groups.Count,
            ["startIndex"] = startIndex,
            ["itemsPerPage"] = page.Count,
            ["Resources"] = new JsonArray([.. page.Select(Resource)]),
        });
    }

    private StandInAnswer Create(string body)
    {
        var sent = JsonNode.Parse(body)!;
        var externalId = sent["externalId"]?.GetValue<string>();
        if (string.IsNullOrEmpty(externalId) || externalId.Length > 256)
        {
            return Refuse(400, "invalidValue");
        }
        if (_groups.Values.Any(g => g.ExternalId == externalId))
        {
            return Refuse(409, "uniqueness");
        }
        return Write(201, NewId(), externalId, sent);
    }

    private StandInAnswer Replace(StandInGroup group, string body)
    {
        var sent = JsonNode.Parse(body)!;
        var externalId = sent["externalId"]?.GetValue<string>();
        return externalId != null && externalId != group.ExternalId
            ? Refuse(400, "mutability")
            : Write(200, group.Id, group.ExternalId, sent);
    }

    private StandInAnswer Write(int status, string id, string externalId, JsonNode sent)
    {
        var name = sent["displayName"]?.GetValue<string>();
        var members = sent["members"]!.AsArray().Select(m => m!["value"]!.GetValue<string>()).ToList();
        if (string.IsNullOrWhiteSpace(name) || name.Length > 200 || members.Count > 5000 || !members.TrueForAll(IsFullEmail))
        {
            return Refuse(400, "invalidValue");
        }
        Store(id, externalId, name, members.Select(m => m.Trim().ToLowerInvariant()));
        return new StandInAnswer(status, Resource(_groups[id]));
    }

    private static bool IsFullEmail(string value)
    {
        var email = value.Trim();
        return email.Length is > 0 and <= 254
            && !email.Any(char.IsWhiteSpace)
            && MailAddress.TryCreate(email, out var address)
            && address.Address == email
            && address.User.Length > 0
            && address.Host.Length > 0;
    }

    private string NewId() => $"grp_{++_nextId:D6}";

    private void Store(string id, string externalId, string name, IEnumerable<string> members)
        => _groups[id] = new StandInGroup(id, externalId, name, [.. members.Distinct().Order(StringComparer.Ordinal)]);

    private static JsonNode Resource(StandInGroup group)
        => new JsonObject
        {
            ["schemas"] = new JsonArray("urn:ietf:params:scim:schemas:core:2.0:Group"),
            ["id"] = group.Id,
            ["externalId"] = group.ExternalId,
            ["displayName"] = group.Name,
            ["members"] = new JsonArray([.. group.Members.Select(m => (JsonNode)new JsonObject { ["value"] = m })]),
        };

    private static StandInAnswer Refuse(int status, string? scimType = null)
        => new(status, new JsonObject
        {
            ["schemas"] = new JsonArray("urn:ietf:params:scim:api:messages:2.0:Error"),
            ["status"] = status.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["scimType"] = scimType,
            ["detail"] = JsonSerializer.Serialize("Refused."),
        });
}
