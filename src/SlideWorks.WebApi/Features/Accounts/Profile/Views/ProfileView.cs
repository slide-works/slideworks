using SlideWorks.WebApi.Features.Accounts.Avatars;
using SlideWorks.WebApi.Features.DeviceSessions.Views;

namespace SlideWorks.WebApi.Features.Accounts.Profile.Views;

// GET /api/me/profile and the answer of every profile write (src/contracts/screens/profile.json, C3): three panels
// and the person's signed-in phones (K4), none of them current, since the profile is read with the cookie. McpUrl is the address an
// agent is connected with.
public sealed record ProfileView(IdentityPanel Identity, AccountPanel Account, IReadOnlyList<AgentRow> Agents, IReadOnlyList<DeviceRow> Devices, string McpUrl);

// Colour is the key the person chose (null while they chose none, so Avatar.Colour is the hash-picked one); Colours is every key.
public sealed record IdentityPanel(string Name, string Email, AvatarView Avatar, string? Colour, IReadOnlyList<string> Colours, bool HasPhoto);

// TimeZone is an IANA id or null; AdminUrl is always the admin people page, never null (the contract has no null there); only IsAdmin says whether to show it.
public sealed record AccountPanel(string? TimeZone, IReadOnlyList<TimeZoneOption> TimeZones, bool IsAdmin, string AdminUrl);

// One connected agent: Id is its token family id; ConnectedLabel says "Unknown" for families from before the time was kept.
public sealed record AgentRow(Guid Id, string ClientName, string ConnectedLabel, string? LastUsedLabel);
