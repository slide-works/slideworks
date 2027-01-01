using System.Security.Cryptography;
using Agoda.IoC.Core;
using SlideWorks.Core.Wheels;

namespace SlideWorks.WebApi.Realtime.Presenting;

[RegisterSingleton(For = typeof(IWheelDraw))]
public sealed class WheelDraw : IWheelDraw
{
    // Land is drawn in thousandths of a slice.
    private const int MOST_OFF_CENTRE = 350;

    private const double THOUSAND = 1000;

    public int Pick(int count) => RandomNumberGenerator.GetInt32(count);

    public double Land() => RandomNumberGenerator.GetInt32(-MOST_OFF_CENTRE, MOST_OFF_CENTRE + 1) / THOUSAND;
}
