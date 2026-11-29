using System.Net;
using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.DeviceSessions.Views;

namespace SlideWorks.WebApi.Features.LiveSpeech.Pairing;

// TODO: replaced by the real pairing codes (hashed, two minutes, single use) and the rate-limited pair; until then both
// answer their samples.
[RegisterPerRequest(For = typeof(IDevicePairing))]
public class DevicePairingStub : IDevicePairing
{
    public Task<PairingView> MintAsync() => Task.FromResult(LiveSpeechSamples.Read<PairingView>(LiveSpeechSamples.PAIRING));

    public Task<DeviceSessionExchangeView> PairAsync(PairRequest request, IPAddress? remoteAddress)
        => Task.FromResult(LiveSpeechSamples.Read<DeviceSessionExchangeView>(LiveSpeechSamples.PAIR_EXCHANGE));
}
