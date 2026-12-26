# Chart guidance

A number means nothing until the reader knows **over what period**, **relative to what**, and **compared with what**. Settle those three first. Picking the chart is the easy part.

This guide covers presenting data. Querying and aggregating it comes first and has its own guide: `data_guide`.

## Order of work

1. Write down the question the chart answers, in one sentence.
2. Run the context check below and fill the gaps.
3. Pick the chart from the question.
4. Apply the display rules.
5. Run the final check before handing it over.

If the data lacks a period, a yardstick, or a comparison, look for it in the source. If it isn't there, ask. If nobody can supply it, publish the chart with the gap stated on it. Never invent or estimate a denominator silently.

## 1. Context check

### Core three: every number needs these

**Period: over how long?**
"200 bugs" could be a week or a year. State the period and the bucket size ("per week, Jul to Sep"). Show progression over time whenever the data allows it.

**Yardstick: relative to how much?**
200 bugs in 3 months from 1 engineer is a very different story from 200 bugs from 2,000 engineers. Divide by something that explains the size of the number.

**Comparison: is that good or bad?**
Show at least one of: the previous period, the same period last year, a target, or a peer group. Say which direction is good if it isn't obvious.

### Also check

| Check | Why it matters |
|---|---|
| **Definition** | What counts as a "bug"? If the definition or the tracking changed midway, the trend may be fake. Mark the date it changed. |
| **Coverage** | Who or what is included? Build time from 60% of developers is not everyone's build time. |
| **Flow or stock** | Bugs *opened this month* (flow) and bugs *open right now* (stock) are different metrics. Never mix them or leave it unclear. |
| **Aggregation** | Avoid averages and prefer percentiles. To choose, use the `data_guide` guide. |
| **Noise** | Is the change bigger than the normal wobble? See "Signal or noise". |
| **Mix** | Did the thing change, or did the make-up of the group change? An overall rate can worsen while every team improves. Split by segment to check. |
| **Side effects** | What could get worse while this improves? Pair speed with quality, e.g. deploy frequency with change failure rate. |

## 2. Choosing the yardstick

Different denominators answer different questions. Choose the one that matches the question:

| Question | Yardstick for bugs |
|---|---|
| How much load is on the team? | per engineer |
| Is the quality of our changes improving? | per 100 deployments or merged changes |
| How much does it hurt customers? | per million orders or sessions |

Rules:

- Prefer a denominator that measures **opportunity for the event to happen**.
- Show the raw count alongside the rate. A rate alone hides scale, and a count alone hides context.
- Check whether the denominator moved. Bugs per engineer falls if you hire, even if nothing improved.
- Be careful with small denominators. 1 failure in 2 deployments is "50%", so show the n.
- Use the average or matching denominator for each period, not today's headcount applied to last year.
- Use per-person rates to size a group. Do not use them to rank individuals.

### Worked example (illustrative numbers)

| | Q2 | Q3 | Change |
|---|---|---|---|
| Bugs reported | 150 | 200 | +33% |
| Engineers | 25 | 40 | +60% |
| **Bugs per engineer** | **6.0** | **5.0** | **-17%** |
| Deployments | 1,000 | 2,000 | +100% |
| **Bugs per 100 deployments** | **15** | **10** | **-33%** |

- Bad: "We had 200 bugs."
- Still bad: "We had 200 bugs in Q3, up 33%."
- Good: "Bugs per 100 deployments fell from 15 to 10 in Q3. Total bugs rose from 150 to 200 because we shipped twice as much."

The raw count and the rate point in opposite directions. That is why both are needed.

## 3. Choosing the time view

- **Bucket size:** match it to how often someone can act on the metric. Daily for incidents, weekly for delivery, monthly or quarterly for strategy.
- **Too spiky?** Widen the bucket or add a rolling average, and keep the raw points visible behind it.
- **History:** aim for at least 8 to 12 points. Two points are a difference, not a trend.
- **Seasonality:** compare like with like, such as the same weekday or the same month last year.
- **Unfinished periods:** drop the current partial bucket or mark it clearly. Otherwise the line always appears to crash at the end.
- **Late-arriving data:** bugs from last week's release haven't all been found yet. Mark recent periods as provisional.
- **Missing data:** show a gap, not a zero, and don't draw a line across it.
- **Cumulative totals:** avoid them for performance. They only go up, so they hide a slowdown. They are fine for progress towards a fixed total.

### When time is not the main axis

Some questions are about spread, relationship, or ranking. Use the right chart for those, but still:

- state the period in the subtitle, and
- show change where possible, e.g. a marker for the previous period.

## 4. Choosing the chart

| Question | Use | Notes |
|---|---|---|
| How has one metric changed? | **Line** | Default choice. Add a target or baseline line. |
| How many per period? | **Columns** | Good for counts with about 12 buckets or fewer. Otherwise use a line. |
| How have several things changed? | **Multi-line**, up to about 4 | Beyond that, use small multiples with the same y-axis, or grey out all but the one that matters. |
| Has the rate changed, and the volume behind it? | **Two stacked panels** sharing the time axis | Rate on top, volume below. Not a dual axis. |
| Are we keeping up? | **Columns for opened and closed**, plus a panel for the **open total** | Shows flow and stock together. |
| Are we on target? | **Line with target line**; for a snapshot, a **bullet chart** | Not a speedometer dial. |
| How do categories compare? | **Horizontal bars**, sorted by value | Add a marker for the previous period. |
| What changed between two dates? | **Dumbbell** or **slope chart** | Only when the points in between don't matter or don't exist. |
| What makes up the total? | **Horizontal bars**, sorted, labelled with % and count | This replaces the pie. |
| How is the make-up shifting? | **100% stacked columns**, up to about 4 groups | State the total for each period. If the middle groups matter, use one line per group. |
| What drove the change from A to B? | **Waterfall** | Start and end bars from zero. |
| How spread out are the values? | **Histogram**; **box plot** to compare groups | Show n for each group. |
| How is the spread changing? | **Percentile lines** over time | Name the percentile on each line. |
| Are two things related? | **Scatter** | State that correlation is not cause. |
| When does it happen? | **Heatmap** (e.g. weekday by hour) | One colour, light to dark. |
| Where do people drop off? | **Horizontal bars per step** with conversion % | Compare with the previous period. |
| Did the experiment work? | **Effect with confidence interval**, and a zero line | Show sample size and duration. |
| What is the headline number? | **Stat tile**: value, period, rate, change, sparkline | Never the value alone. |
| What are the exact values? | **Table** | Also better than a chart for only 2 or 3 numbers. |

### Never use

| Avoid | Why | Use instead |
|---|---|---|
| **Pie or donut** | Angles are hard to compare, values are often left off, and there is no time element | Sorted bars, or 100% stacked columns over time |
| **Speedometer or gauge dial** | One value, no history, lots of space | Stat tile with sparkline, or bullet chart |
| **Dual y-axes** | The scales are arbitrary, so any two lines can be made to look related | Two stacked panels, or divide one by the other |
| **3D anything** | Distorts size | The flat version |
| **Lines across unordered categories** | Implies a progression that doesn't exist | Bars |
| **Word cloud for data** | Size is not readable as quantity | Sorted bars |

If someone asks for a pie chart, make the sorted bar version and say why in one line.

## 5. Drawing it in SlideWorks

Use a layout first. When no layout can show everything you have, make a picture: call `image_guide`. Don't pass one chart off as another.

| Chart in the guide | In SlideWorks |
|---|---|
| Line, multi-line, percentile lines, line with a target | `chart` layout (3 series, 12 points), else picture `line` (4 series, 24 points). The target is `compare` |
| Columns; opened and closed | `chart` layout, `kind` `bar`; set `highlight` for opened and closed |
| Small multiples | picture `small-multiples` |
| Sorted horizontal bars, with the previous period | `bars` layout (6 bars), with `was` |
| Dumbbell | picture `before-after` |
| Slope | picture `slope` |
| 100% stacked columns | `chart` layout, `kind` `stacked` (up to 3 groups), or picture `stacked` (up to 4), with the shares as the values |
| Waterfall, heatmap | pictures `waterfall`, `heatmap` |
| Two stacked panels | No single picture. Two `line` pictures, each with `slot` `column`, side by side in the `two-column` layout, or two slides |
| Histogram | `chart` layout, `kind` `bar`, one column per bucket |
| Bullet chart | `bars` layout, 2 to 6 bars in one unit, with `was` as the target and `wasLabel` naming it. For one metric, use `big-number` layout with the target in the caption |
| Stat tile | `big-number` layout, with the period, rate and change in the caption and detail. It has no sparkline |
| Exact values | `table` layout (2 to 6 columns, 1 to 6 rows) |
| Scatter | picture `scatter` (up to 300 dots in 3 groups, with the trend line) |
| Box plot | picture `box-plot` (up to 8 rows, from percentiles you worked out) |
| Confidence interval | picture `confidence-interval` (up to 8 rows, from intervals you worked out) |

**Opened and closed.** Without `highlight`, two series get no values over the bars. With it, only that series' values are written, and none if any is too wide for its bar. Put the other key numbers in the caption, and show the open total on a second slide.

**100% stacked columns.** Only the first and last totals are written, and with shares both are 100%. Put each period's total in the caption or the speaker notes.

**Two stacked panels.** Side by side, put the rate on the left, give both pictures the same x labels and name each measure in its column's `title`. No picture draws plain columns, so to show the volume as columns use two slides (`chart` layout, `kind` `bar`). `small-multiples` doesn't work, because its panels share one unit.

**Bullet chart.** The target is drawn only as a dashed outline, so write its number in each bar's `note`.

Where the display rules go on a slide:

- The finding is the slide's headline, never a title inside the picture.
- The metric, unit, yardstick and period go in the kicker or caption. A kicker holds 60 characters; `two-column` and `table` have no caption, so the rest goes in the speaker notes.
- The source, date and definition go in the caption, a source slot where the layout has one, or the speaker notes.

## 6. Display rules

**Words**

- The title states the finding: "Bugs per 100 deployments fell by a third in Q3", not "Bug metrics".
- Only claim what the data shows. "Fell after we added the linter" is fine. "Fell because of the linter" needs evidence.
- The subtitle carries the metric, unit, yardstick, period, and bucket: "Production bugs per 100 deployments, monthly, Jan to Sep 2026".
- The footer carries the source, the date pulled, the definition, and any exclusions.

**Numbers**

- Always show values. Label the first, last, and notable points directly, or every bar if there are few.
- Percentages always come with the count behind them: "12% (24 of 200)".
- Say "percentage points" when a percentage changes. 10% to 15% is +5 points, or +50%.
- Round to what matters. "5.0 per engineer", not "5.0247".

**Axes**

- Bars and columns start at zero, always.
- Lines may start above zero if the detail matters. Say so on the chart.
- Panels meant for comparison share the same scale.
- Time runs left to right with even spacing, even when data is missing.
- Use a log scale only for very wide ranges or growth rates, and label it.

**Context on the chart**

- Draw the target or baseline as a thin labelled line.
- Annotate events that may explain a change: releases, reorgs, incidents, tracking changes.

**Colour and clutter**

- One strong colour for what matters, grey for the rest.
- Keep the same colour for the same thing across every chart.
- Don't rely on red versus green alone. Add a label, symbol, or position.
- Label lines directly rather than using a legend, where there is room.
- Remove heavy gridlines, borders, shadows, and decoration.
- One message per chart. If it needs two titles, it is two charts.

## 7. Signal or noise

- Rule of thumb for counts of independent events: normal wobble is about **plus or minus twice the square root**. A usual 100 can land between 80 and 120 with nothing having changed. A usual 25 can land between 15 and 35. Real data is often noisier than this.
- With enough history, show the usual range as a shaded band and call out only what falls outside it, or a sustained run on one side of the average.
- If the change is within the normal range, title it that way: "No clear change in bug rate since June".

## 8. Common metrics

Defaults, not rules. Adjust to the question.

| Metric | Yardstick | Chart |
|---|---|---|
| Bugs | per 100 deployments, plus raw count | Two panels: rate line, count columns |
| Bug backlog | opened vs closed, and age of open bugs | Columns plus open total |
| Incidents | per 1,000 deployments or per service, split by severity | Columns by month |
| Change failure rate | failed deployments / all deployments | Line, with deployment count below |
| Build or CI time | per run | Percentile lines |
| Lead or cycle time | per item | Percentile lines, or a scatter of finished items |
| Flaky tests | failures that pass on retry / all runs | Line, plus sorted bars of worst offenders |
| Tool adoption | active users / eligible users | Line with target |
| Cloud or AI spend | per order, per engineer, or per request | Two panels: unit cost, total cost |
| Survey results | % of responses, with response rate | Stacked bars per question, compared with last survey |

## 9. Final check

Do not hand over the chart until each answer is yes:

- [ ] Can a reader tell the period and bucket size without asking?
- [ ] Is there a yardstick, and is the raw count visible too?
- [ ] Is there something to compare against?
- [ ] Does it show progression over time, or is there a good reason it doesn't?
- [ ] Are the actual values readable?
- [ ] Is it clear what is being counted, and who or what is included?
- [ ] Are partial periods and missing data marked?
- [ ] Is the change bigger than normal variation, or does the title say it isn't?
- [ ] Does the title state the finding without overclaiming?
- [ ] Would the reader's first question already be answered?

## Reviewing someone else's chart

Give the questions a sceptical reader would ask first, in this order: over what period, relative to what, compared with what, and what counts. Then comment on chart type, then on styling. Offer the corrected version rather than only the critique.
