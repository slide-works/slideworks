namespace SlideWorks.WebApi.Realtime.Presenting;

// What a join changes in the stored state, as it was just before: the entries, who holds control, and the idle mark. Kept so a
// join whose group step failed can put exactly that back (Live.Rollback).
internal sealed record JoinMemento(IReadOnlyList<StoredEntry> Entries, string? ControlClientId, string? ControlName, Mark? IdleSince);
