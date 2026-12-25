namespace SlideWorks.LoadTest;

// One phone's read after a presenter's action: whether it got its view, when the phone heard of the action and when it had
// read (both from the action being sent), how long the read itself took, and the view's size.
public sealed record PhoneRead(bool Ok, double HeardMs, double ReadMs, double DoneMs, int Bytes);
