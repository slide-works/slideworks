namespace SlideWorks.WebApi.Realtime.Presenting;

// What IPresentations.RoleAndControlAsync reads for one connection under one registry lock: the role it joined the deck with (null
// when it has not joined) and whether it may drive the presentation.
public sealed record RoleAndControl(PresentationRole? Role, bool CanDrive);
