using System.Collections.Concurrent;
using System.Net;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Realtime;

// A client that skips negotiation (D20): the SPA opens /hubs/deck with WebSockets and skipNegotiation first, so with two
// pods and no sticky sessions it never sends a negotiate request to a pod other than the one that takes its WebSocket.
// The hub contract is unchanged: the client names the same URL and the signed-in user rides the WebSocket upgrade.
[TestFixture]
[CancelAfter(60000)]
public class SkipNegotiationTests : ApiTestFixture
{
    [Test]
    public async Task JoinDeck_WhenClientSkipsNegotiation_ShouldReceiveDeckChanged()
    {
        var deck = await SharingApi.CreateDeckAsync(Client, "Skip negotiation deck");
        var requests = new ConcurrentQueue<string>();
        await using var client = await SkippingClient.StartAsync(Factory, SignedInAs, requests);

        await client.Connection.InvokeAsync("JoinDeck", deck);
        await Factory.Services.GetRequiredService<IDeckEvents>().PublishAsync(new DeckChanged(deck));

        (await client.NextAsync()).GetProperty("deckId").GetString().ShouldBe(deck);
        requests.ShouldNotContain(path => path.Contains("negotiate", StringComparison.OrdinalIgnoreCase), "a skipping client sends no negotiate request");
    }

    [Test]
    [NeedsRedis]
    public async Task JoinDeck_WhenConnectedOnInstanceB_ShouldReceiveSendsFromInstanceA()
    {
        await using var pods = await TwoInstances.StartAsync(Clock);
        using var owner = pods.A.ClientFor(TestUser.Sam);
        var deck = await SharingApi.CreateDeckAsync(owner, "Skip negotiation backplane deck");
        var requests = new ConcurrentQueue<string>();
        await using var client = await SkippingClient.StartAsync(pods.B.Factory, TestUser.Sam, requests);
        await client.Connection.InvokeAsync("JoinDeck", deck);

        await pods.A.Services.GetRequiredService<IDeckEvents>().PublishAsync(new DeckChanged(deck));

        (await client.NextAsync()).GetProperty("deckId").GetString().ShouldBe(deck);
        requests.ShouldNotContain(path => path.Contains("negotiate", StringComparison.OrdinalIgnoreCase));
    }

    // A .NET client as the SPA's: WebSockets only, SkipNegotiation, the test sign-in header on the upgrade. It records every
    // plain HTTP request it makes, which for a skipping client is none.
    private sealed class SkippingClient : IAsyncDisposable
    {
        private readonly Channel<JsonElement> _events = Channel.CreateUnbounded<JsonElement>();

        private SkippingClient(WebApplicationFactory<ApiMarker> factory, TestUser user, ConcurrentQueue<string> requests)
        {
            var server = factory.Server;
            Connection = new HubConnectionBuilder()
                .WithUrl(new Uri(server.BaseAddress, DeckHub.PATH), options =>
                {
                    options.Transports = HttpTransportType.WebSockets;
                    options.SkipNegotiation = true;
                    options.HttpMessageHandlerFactory = _ => new RecordingHandler(server.CreateHandler(), requests);
                    options.WebSocketFactory = async (context, cancellationToken) =>
                    {
                        requests.Enqueue("websocket " + context.Uri.AbsolutePath);
                        var socket = server.CreateWebSocketClient();
                        socket.ConfigureRequest = request => request.Headers[TestAuthScheme.HEADER] = user.Email;
                        return await socket.ConnectAsync(context.Uri, cancellationToken);
                    };
                })
                .Build();
            Connection.On<JsonElement>(DeckHub.EVENT_METHOD, e => _events.Writer.TryWrite(e));
        }

        public HubConnection Connection { get; }

        public static async Task<SkippingClient> StartAsync(WebApplicationFactory<ApiMarker> factory, TestUser user, ConcurrentQueue<string> requests)
        {
            var client = new SkippingClient(factory, user, requests);
            try
            {
                await client.Connection.StartAsync();
            }
            catch
            {
                await client.DisposeAsync();
                throw;
            }
            return client;
        }

        public async Task<JsonElement> NextAsync()
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            return await _events.Reader.ReadAsync(timeout.Token);
        }

        public ValueTask DisposeAsync() => Connection.DisposeAsync();
    }

    private sealed class RecordingHandler(HttpMessageHandler inner, ConcurrentQueue<string> requests) : DelegatingHandler(inner)
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            requests.Enqueue($"{request.Method} {request.RequestUri?.AbsolutePath}");
            return base.SendAsync(request, cancellationToken);
        }
    }
}
