namespace SlideWorks.WebApi.Features.Usage;

// An admin's choice about usage counts, stored under ServerSettingKeys.USAGE_COUNTS. Off comes first: a stored value this
// version doesn't know is read as the first member.
public enum UsageCounts
{
    Off,
    On,
}
