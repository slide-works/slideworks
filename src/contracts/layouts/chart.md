Surface: light. Steps: none.

## chart

A line, bar or stacked column chart of 1–3 series, with an optional highlighted series, comparison line, marker line and caption.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `kicker` | text | no | up to 60 chars |  |
| `headline` | text | yes | up to 100 chars |  |
| `emphasis` | emphasis | no | 1–3 entries, each `text` (up to 60 chars; the phrase must occur exactly once in its target), `tone` and optional `in`; targets `headline` | Phrases of the slide's display text drawn in a tone. Each must occur exactly once in the text it is in |
| `kind` | `line` or `bar` or `stacked` | yes |  |  |
| `xLabels` | list of text | yes | 2–12 items; each up to 12 chars |  |
| `series` | list of object | yes | 1–3 items |  |
| `series[].name` | text | yes | up to 30 chars |  |
| `series[].values` | list of number | yes | 2–12 items; each -1,000,000,000 to 1,000,000,000 | One number per xLabel |
| `highlight` | whole number | no | 1 to 3 | The series the headline is about, 1 is the first, at most the number of series (up to 3): it is drawn in the accent, the others go quiet and every series is named on the chart instead of in a legend |
| `compare` | object | no |  | A thin dashed grey line to compare against, such as a target or last year. Not with kind stacked |
| `compare.name` | text | yes | up to 30 chars |  |
| `compare.values` | list of number | yes | 2–12 items; each -1,000,000,000 to 1,000,000,000 | One number per xLabel |
| `yUnit` | text | no | up to 8 chars | A short unit for the y axis, such as 'wk' or '%' |
| `caption` | text | no | up to 160 chars |  |
| `callout` | block `callout` | no |  | Under the chart; the plot shrinks to make room |
| `callout.tone` | `accent` or `positive` or `negative` or `inverse` | yes | aliases `good` = `positive`, `bad` = `negative`, `info` = `accent` | Colours from the deck's palette |
| `callout.fill` | `soft` or `solid` | no | default `soft` | 'soft' (the default) tints it; 'solid' fills it with the tone's colour |
| `callout.text` | text | yes | up to 220 chars |  |
| `callout.reveal` | `with-slide` or `last` | no | default `with-slide` | 'with-slide' (the default) shows it with the slide; 'last' shows it as one more step after the others |
| `marker` | object | no |  | A dashed vertical line with a label. On a bar chart with no highlight, the bars before it are drawn lighter |
| `marker.x` | number | yes | 1 to 12 | 1 is the first xLabel; 3.5 sits between the third and the fourth |
| `marker.label` | text | yes | up to 20 chars |  |
