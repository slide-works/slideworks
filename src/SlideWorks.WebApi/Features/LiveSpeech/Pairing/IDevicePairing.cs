using System.Net;
using SlideWorks.WebApi.Features.DeviceSessions.Views;

namespace SlideWorks.WebApi.Features.LiveSpeech.Pairing;

// Signing a phone in by scanning the laptop's QR (L6). The code belongs to the signed-in person who showed it; a phone
// that scans it gets a device session as the exchange answers.
public interface IDevicePairing
{
    Task<PairingView> MintAsync();

    Task<DeviceSessionExchangeView> PairAsync(PairRequest request, IPAddress? remoteAddress);
}
