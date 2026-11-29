namespace SlideWorks.WebApi.Features.LiveSpeech.Data;

// A phone-sign-in pairing code behind the QR (L6/L8), stored only as its hash. It carries no deck. Marked used when redeemed;
// never deleted. Written only under Features/LiveSpeech and Realtime/Captions.
public class DevicePairingCodeRow
{
    public Guid Id { get; set; }

    public required string CodeHash { get; set; }

    public Guid UserId { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? UsedAt { get; set; }
}
