using System.Reflection;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.Support;

// An ILiveStore that forwards to a real one and lets a test run code just before or just after any call, to fail it or to
// let "another holder" write in the gap a stale holder would be paused in. Hooks get the method name and its arguments.
public class HookedLiveStore : DispatchProxy
{
    private ILiveStore _inner = null!;

    public Action<string, object?[]>? Before { get; set; }

    public Action<string, object?[]>? After { get; set; }

    public static (ILiveStore Store, HookedLiveStore Hooks) Wrap(ILiveStore inner)
    {
        var store = Create<ILiveStore, HookedLiveStore>();
        var hooks = (HookedLiveStore)(object)store;
        hooks._inner = inner;
        return (store, hooks);
    }

    protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
    {
        var method = targetMethod ?? throw new InvalidOperationException("No method");
        var arguments = args ?? [];
        Before?.Invoke(method.Name, arguments);
        object? result;
        try
        {
            result = method.Invoke(_inner, arguments);
        }
        catch (TargetInvocationException e)
        {
            throw e.InnerException ?? e;
        }
        After?.Invoke(method.Name, arguments);
        return result;
    }
}
