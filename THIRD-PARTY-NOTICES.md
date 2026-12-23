# Third-party notices

SlideWorks is MIT licensed (see `LICENSE`). The packages and themes below are used for drawing code and charts. Each is
used as published, unmodified, and keeps its own licence.

| Name | Version | Licence | Link |
|---|---|---|---|
| Shiki (`shiki`) | 4.8.2 | MIT | https://github.com/shikijs/shiki |
| Apache ECharts (`echarts`) | 6.1.0 | Apache-2.0 | https://echarts.apache.org |
| elkjs (`elkjs`) | 0.12.2 | EPL-2.0 OR GPL-3.0-or-later | https://github.com/kieler/elkjs |
| JetBrains Mono (`@fontsource/jetbrains-mono`) | 5.3.1 | OFL-1.1 | https://github.com/JetBrains/JetBrainsMono |
| One Light theme (`one-light`, from `@shikijs/themes`) | 4.8.2 | MIT | https://github.com/shikijs/textmate-grammars-themes |
| Night Owl theme (`night-owl`, from `@shikijs/themes`) | 4.8.2 | MIT | https://github.com/sdras/night-owl-vscode-theme |

## elkjs

elkjs is offered under `EPL-2.0 OR GPL-3.0-or-later`. SlideWorks uses it under the Eclipse Public License 2.0
(https://www.eclipse.org/legal/epl-2.0/), unmodified, and loads it only on demand, in a JavaScript chunk of its own that
holds nothing else, so the EPL-2.0 file-level terms cover that file alone. The source of elkjs is at the link above.

## Fonts

JetBrains Mono is licensed under the SIL Open Font License 1.1 (https://openfontlicense.org). The font files are
served from this app's own origin through `@fontsource/jetbrains-mono`; no font CDN is called.

## Themes

The two Shiki themes are bundled in `@shikijs/themes`, which is MIT licensed. SlideWorks does not change the themes'
colours in the package; where a colour is under 4.5:1 contrast on the code window, `src/contracts/code-theme.json`
names a replacement that is applied when the code is drawn.
