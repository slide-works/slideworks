namespace SlideWorks.Core.Wheels;

// The chance in a spin (SW-623 C2). Only the server draws.
public interface IWheelDraw
{
    // From 0 to count - 1.
    int Pick(int count);

    // From -0.35 to 0.35.
    double Land();
}
