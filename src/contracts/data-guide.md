# Data aggregation

**Avoid averages, prefer percentiles.** That is the default, not a law. The real decision is **what you are optimising for**, because the aggregation decides whose experience counts and whose disappears.

## Order of work

1. State what you want to improve, and for whom.
2. Decide what one row is.
3. Look at the distribution before summarising it.
4. Choose the aggregation.
5. Calculate it correctly.
6. Name it fully, so nobody has to ask how it was made.

If the goal isn't clear, ask: "Whose experience are we trying to improve?" If nobody can answer, report several percentiles side by side and say that the choice is still open.

## 1. Choose by what you are optimising for

| Optimising for | Use | Typical example |
|---|---|---|
| The typical case | **P50** | A quick sense of a normal day |
| A good experience for most people | **P75** | The pass mark for Core Web Vitals |
| The hard cases that matter | **P90 or P95** | Build time, customer-facing performance at scale |
| The extreme tail | **P99** | High-volume calls inside your own network |
| A limit that must not be crossed | **Share over the threshold** | "% of builds over 10 minutes" |
| Total cost or capacity | **Sum**, or average x count | Cloud spend, compute minutes |
| Overall movement at large scale | **Average**, if it passes the test in section 3 | Velocity across a large organisation |
| How often something happens | **Rate**: total events / total opportunities | Conversion, failure rate |

A percentile is a boundary, not a group. P90 means 90% of cases are at or below that value, so it marks where the slowest 10% *begins*. If the group you care about is about 1 in 10, P90 sits at its edge and P95 sits near its middle. If you can tag the group directly, such as builds touching a core module, measure it on its own as well.

## 2. Why high percentiles are often the right target

### Build time: optimise for the big refactor

Build time depends heavily on what changed. A small change at the edge of the dependency tree compiles incrementally and quickly. A change to a core module can rebuild nearly everything.

Illustrative numbers for 100 builds: 60 take 1 minute, 25 take 2 minutes, and 15 are refactors that take 12 minutes. Then the refactor builds are cut to 6 minutes.

| | Before | After |
|---|---|---|
| P50 | 1 min | 1 min |
| P75 | 2 min | 2 min |
| **P90** | **12 min** | **6 min** |
| Average | 2.9 min | 2.0 min |

P50 and P75 say nothing happened. The average moves, but 2.9 minutes describes nobody's build. P90 shows the problem and the win.

If you want more large refactors to happen, their builds are the ones to make faster. Watch the *number* of those builds too: if people give up on refactoring, P90 improves for the wrong reason.

### Customer performance: optimise for the users you are losing

At web scale, a conversion gain of around 1% can be a significant win. Users with a good experience may have little left to gain. Users with a terrible one may be leaving because of it, so improving the tail can turn them into buyers.

- P75 is a sensible minimum. The Core Web Vitals choice of P75 balances covering most visits against being skewed by outliers.
- Go to P90 or beyond when you have the volume and the slow users are worth winning.
- Treat "a faster tail means more sales" as a hypothesis. Test it, and judge the test on conversion, not on the percentile.

### Internal calls: go higher still

One page or request often makes many internal calls, so rare slowness stops being rare. If a request makes 50 independent calls and each has a 1% chance of being slow, about 40% of requests hit at least one slow call. That is why P99 matters inside the network.

## 3. When an average is fine

Use an average when either is true:

- **It matches the P50 and you have plenty of data.** Compare the two. If they stay within about 10% of each other, the average is telling the same story and a P50 adds nothing. Recheck occasionally.
- **You need the total.** Average x count gives the total. A percentile can't do that.

Large scale alone is not enough. Volume makes an average **stable**, but the shape of the data decides whether it is **representative**. Millions of rows with a long slow tail give a very precise average that still hides the tail.

Matching the P50 only shows that the average represents the *typical* case. If you are optimising for the hard cases, you still need a high percentile.

## 4. Decide what one row is

The same data gives different answers depending on the unit:

| One row is | It answers | Watch for |
|---|---|---|
| A build | How long do builds take? | Heavy users dominate |
| A developer | How long do developers wait? | Aggregate per person first, then across people |
| A merge request | How painful is one change? | Large changes trigger many builds |

Then settle, and write down:

- **Exclusions:** failed, cancelled, and retried runs, bots, internal traffic.
- **Timeouts:** keep them, or report them separately. Dropping them removes the worst cases and flatters the tail.
- **Unfinished items:** an open merge request has no cycle time yet, so the slowest work is missing. Report the count and age of open items alongside.
- **Outliers:** remove a value only if it is wrong, not because it is ugly.

## 5. Look at the shape first

Plot a histogram, or pull P50, P75, P90, P95, P99, average, max, and count.

- **Average close to P50:** roughly balanced. Either works for the typical case.
- **Average well above P50:** a long tail. Use percentiles.
- **Two humps:** two different things mixed together, such as cached and uncached builds. Split them, then aggregate each.

Also split by the segments that matter, such as mobile and desktop, country, or repository. One overall number can hide a segment that is getting worse.

## 6. Calculate it correctly

- **Never average percentiles.** The monthly P90 is not the average of 30 daily P90s. Recalculate from raw rows, or store mergeable histograms or sketches (t-digest, DDSketch, HDR histogram).
- **Never average rates or averages.** Divide total by total. Team A fails 1 of 2 deployments (50%) and team B fails 2 of 100 (2%). The average says 26%. The real rate is 3 of 102, or 2.9%.
- **Don't add percentiles.** The P90 of each pipeline step does not sum to the P90 of the pipeline. Measure end to end.
- **Have enough rows.** Aim for at least 10 values beyond the percentile, per time bucket and segment: 100 rows for P90, 200 for P95, 1,000 for P99. Treat these as minimums. With fewer, use a wider time bucket or a lower percentile.
- **Know your function.** Many databases use approximate percentiles. That is usually fine at volume, but don't compare numbers from two different methods.
- **Keep it consistent.** Changing the percentile, filter, or unit starts a new metric. Recalculate the history or mark the break.

## 7. Pick one, and guard it

- Choose **one primary aggregation** to optimise. Tracking five means optimising none.
- Add a guardrail only where there is a real trade-off, such as P50 to confirm the typical case didn't get slower while you fixed P90.
- Decide before looking at the results. Don't pick the percentile that makes the change look best.

## 8. Name it fully

State the aggregation, the measure, the unit, the exclusions, and the time bucket:

- Bad: "Build time: 12 min"
- Good: "P90 build time per CI run, weekly, excluding cancelled runs: 12 min (n = 4,200)"

## Starting points

Adjust these to the goal.

| Metric | Start with | Because |
|---|---|---|
| Local or CI build time | P90 or P95 | Protects large refactors |
| Customer-facing page performance | P75 minimum, P90 at scale | The slow users are the ones to win back |
| Internal service latency | P99 | Many calls per request |
| Velocity across many teams | Average, if close to P50 | Stable at scale |
| Lead or cycle time | P50 and P90 | Typical flow, and where work gets stuck |
| Conversion, failure rate | Total / total | It is a rate |
| Cloud or AI spend | Sum, plus cost per unit | The total is the point |

## Final check

- [ ] Can you say in one sentence what this is optimising for?
- [ ] Does the aggregation expose the cases you care about, rather than hide them?
- [ ] If it's an average, has it been compared with the P50, or is a total what you need?
- [ ] Is it clear what one row is and what was excluded?
- [ ] Was it calculated from raw rows or mergeable data, not from other averages or percentiles?
- [ ] Are there enough rows in every bucket and segment?
- [ ] Does the name say all of this?

Next: use `chart_guide` to present it.
