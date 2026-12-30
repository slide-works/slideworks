# Third-party notices

SlideWorks is MIT licensed (see `LICENSE`). The packages and themes below are used for drawing code and charts. Each is
used as published, unmodified, and keeps its own licence.

| Name | Version | Licence | Link |
|---|---|---|---|
| Shiki (`shiki`) | 4.8.2 | MIT | https://github.com/shikijs/shiki |
| Apache ECharts (`echarts`) | 6.1.0 | Apache-2.0 | https://echarts.apache.org |
| zrender (`zrender`, inside the ECharts chunk) | 6.1.0 | BSD-3-Clause | https://github.com/ecomfe/zrender |
| elkjs (`elkjs`) | 0.12.2 | EPL-2.0 OR GPL-3.0-or-later | https://github.com/kieler/elkjs |
| JetBrains Mono (`@fontsource/jetbrains-mono`) | 5.3.1 | OFL-1.1 | https://github.com/JetBrains/JetBrainsMono |
| One Light theme (`one-light`, from `@shikijs/themes`) | 4.8.2 | MIT | https://github.com/shikijs/textmate-grammars-themes |
| Night Owl theme (`night-owl`, from `@shikijs/themes`) | 4.8.2 | MIT | https://github.com/sdras/night-owl-vscode-theme |

## Apache ECharts

Apache ECharts is licensed under the Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0). Its NOTICE file
reads:

```
Apache ECharts
Copyright 2017-2026 The Apache Software Foundation

This product includes software developed at
The Apache Software Foundation (https://www.apache.org/).
```

## zrender

zrender is the drawing library inside ECharts and ships in the same chunk. It is BSD-3-Clause licensed, and its notice is
kept here as the licence asks:

```
BSD 3-Clause License

Copyright (c) 2017, Baidu Inc.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the copyright holder nor the names of its
  contributors may be used to endorse or promote products derived from
  this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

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

## Agent skills

`.claude/skills/humanizer/` is the humanizer skill, a set of writing instructions for coding agents, copied unmodified.
It ships with the source only, not with the app. Its licence is kept beside it and here:

```
MIT License

Copyright (c) 2025 Siqi Chen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
