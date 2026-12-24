namespace SlideWorks.WebApi.Features.Pages;

// Which pages the list shows (C2): every page the actor can see, only their own, those shared with them, or the public
// ones that aren't.
public enum PageScope { All, Yours, Public, Shared }
