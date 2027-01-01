namespace SlideWorks.Core.Wheels;

// Who is on a wheel, who was picked and when it can spin (SW-623 C2). Pure: the caller says whether it is spinning and
// brings the draw, and nothing here reads a clock.
public static class WheelRules
{
    // How long a spin takes. At this time it has landed.
    public const int SPIN_MS = 5000;

    private const int BEFORE_KEPT = 4;

    private const int FEWEST_TO_SPIN = 2;

    // A wheel nobody has touched.
    public static WheelState New(WheelFacts facts) => new(facts.Entries.Count, [], null, false, [], 0);

    public static bool IsSpinning(TimeSpan sinceSpin) => sinceSpin.TotalMilliseconds < SPIN_MS;

    // The last pick counts, whether it stays or comes off first.
    public static bool CanSpin(WheelState state) => state.Total - state.Off.Count >= FEWEST_TO_SPIN;

    // index is the entry TakeOff and PutBack are for; TakeOff without one is for the last pick. The state given comes back when nothing changed.
    public static Result Apply(
        WheelState state,
        WheelFacts facts,
        WheelCommand command,
        int? index,
        bool spinning,
        IWheelDraw draw)
    {
        if (spinning)
        {
            return new Result(state, false);
        }
        var current = Match(state, facts);
        var after = command switch
        {
            WheelCommand.Spin => Spin(current, facts, draw),
            WheelCommand.KeepIn => current is { Last: not null, Stays: false } ? current with { Stays = true } : null,
            WheelCommand.TakeOff => TakeOff(current, facts, index),
            WheelCommand.PutBack => PutBack(current, index),
            // Against the state as kept, so that marks for entries since removed can still be cleared.
            WheelCommand.Reset => state is { Off.Count: 0, Last: null, Before.Count: 0 } ? null : New(facts),
            _ => null,
        };
        return after is null ? new Result(state, false) : new Result(after, true);
    }

    // The state against the entries as they are now. A mark or last pick whose place still holds its name stays there. Each
    // of the others moves to the first entry with its name that none of them has, the last pick first, or is dropped. The
    // state given comes back when nothing changed.
    public static WheelState Match(WheelState state, WheelFacts facts)
    {
        var entries = facts.Entries;
        bool Holds(int index, string name) => index >= 0 && index < entries.Count && entries[index] == name;

        var taken = state.Off.Where(mark => Holds(mark.Index, mark.Name)).Select(mark => mark.Index).ToHashSet();
        if (state.Last is { } kept && Holds(kept.Index, kept.Name))
        {
            taken.Add(kept.Index);
        }

        int? Place(int index, string name)
        {
            if (Holds(index, name))
            {
                return index;
            }
            for (var free = 0; free < entries.Count; free++)
            {
                if (entries[free] == name && taken.Add(free))
                {
                    return free;
                }
            }
            return null;
        }

        var last = state.Last is { } pick && Place(pick.Index, pick.Name) is { } at ? pick with { Index = at } : null;
        var off = new List<WheelMark>();
        foreach (var mark in state.Off)
        {
            if (Place(mark.Index, mark.Name) is { } place)
            {
                off.Add(mark with { Index = place });
            }
        }
        var marks = InOrder(off);
        var stays = last is not null && state.Stays;
        return state.Total == entries.Count && state.Off.SequenceEqual(marks) && state.Last == last && state.Stays == stays
            ? state
            : state with { Total = entries.Count, Off = marks, Last = last, Stays = stays };
    }

    // Null when it can't spin.
    private static WheelState? Spin(WheelState state, WheelFacts facts, IWheelDraw draw)
    {
        if (!CanSpin(state))
        {
            return null;
        }
        var off = state is { Last: { } gone, Stays: false }
            ? InOrder([.. state.Off, new WheelMark(gone.Index, gone.Name, true)])
            : state.Off;
        var on = Enumerable.Range(0, facts.Entries.Count).Except(off.Select(mark => mark.Index)).ToList();
        var picked = on[draw.Pick(on.Count)];
        return state with
        {
            Off = off,
            Last = new WheelPick(picked, facts.Entries[picked]),
            Stays = facts.Keeps,
            Before = state.Last is { } last ? [last.Name, .. state.Before.Take(BEFORE_KEPT - 1)] : state.Before,
            Land = draw.Land(),
        };
    }

    // Null when there is nothing to take off. The last pick is still on until the next spin, and its result stays.
    private static WheelState? TakeOff(WheelState state, WheelFacts facts, int? index)
    {
        if ((index ?? state.Last?.Index) is not { } at || at < 0 || at >= facts.Entries.Count || state.Off.Any(mark => mark.Index == at))
        {
            return null;
        }
        if (state.Last?.Index == at)
        {
            return state.Stays ? state with { Stays = false } : null;
        }
        return state with { Off = InOrder([.. state.Off, new WheelMark(at, facts.Entries[at], false)]) };
    }

    private static WheelState? PutBack(WheelState state, int? index)
        => state.Off.Any(mark => mark.Index == index)
            ? state with { Off = [.. state.Off.Where(mark => mark.Index != index)] }
            : null;

    private static IReadOnlyList<WheelMark> InOrder(IEnumerable<WheelMark> marks) => [.. marks.OrderBy(mark => mark.Index)];

    // The state afterwards, and whether the command changed anything.
    public sealed record Result(WheelState State, bool Changed);
}
