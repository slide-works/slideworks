namespace SlideWorks.WebApi.Features.Playbooks.Views;

// A row's parts at a glance (SW-1430 C3): page parts, whether the playbook has its own text, and page parts missing for the
// reader, and the files its pages bring (a page used twice counts twice).
public sealed record PlaybookPartsSummary(int Pages, bool OwnText, int Missing, int Files);
