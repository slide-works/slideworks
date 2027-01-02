namespace SlideWorks.WebApi.Features.Usage.Admin;

// GET and PUT /api/admin/usage. On is the admin's own choice. LockedOff is true when the server's setting
// Findings:Enabled turns the counts off, whatever the choice.
public sealed record AdminUsageView(bool On, bool LockedOff, string Collector);
