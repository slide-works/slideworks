# Pictures for slides

Use a layout when it can show everything you have and the template allows it. Otherwise make a picture. Don't add up, shorten or leave out data to fit a layout.

## 1. Use a layout first

- Code: the `code` layout. One window, or before and after side by side. At most 12 lines (9 with a callout), 110 characters across (50 each side with before and after). `focus` lights lines step by step.
- A trend, or a stack over time: the `chart` layout, `kind` `line`, `bar` or `stacked`, 1 to 3 series, 2 to 12 points each. `highlight` is the number of the series to draw in the accent. `compare` is a dashed line for a target or last period (not with `stacked`).
- A few named things: the `bars` layout, 2 to 6 bars. `was` on a bar draws what it was before.
- Steps in one straight line: the `flow` layout, 2 to 4 boxes. If anything splits, answers back or is called in turn, make a picture.

Use only a layout the template allows: `list_layouts` with the deck lists them.

## 2. Which picture

| You want to show | Picture | Try first |
|---|---|---|
| How it changed over time | `line` | `chart` layout |
| Better or worse than before | `before-after` | `bars` layout with `was` |
| What makes up the total, over time | `stacked` | `chart` layout, `kind` `stacked` |
| Who moved up or down | `slope` | |
| When it is busy or goes wrong, such as counts by day and hour | `heatmap` | |
| What drove the change | `waterfall` | |
| Many teams, one measure | `small-multiples` | |
| Are two things related | `scatter` | |
| How spread out, across groups | `box-plot` | |
| Did the experiment work | `confidence-interval` | |
| How the parts of a system connect | `architecture` | |
| Who calls whom, in order, and who waits | `sequence` | |
| Where the time goes | `trace` | |
| What the user sees | `browser` (one screen, with notes) or `phones` (1 to 3 screens) | |
| A request and its answer | `api` | |
| Code | `code` | `code` layout |

## 3. Rules

- Show change over time.
- A chart always has something to compare against: a target, last period or the average. `stacked` and `heatmap` have no field for it: put the comparison in the headline, or choose a kind that can show it. `scatter` has no field for it either: its trend line does that job.
- Never a pie or donut. Use bars.
- One highlight a picture. The slide's headline says what the picture shows.
- No title inside the picture.
- No screenshot of a dashboard. Get the numbers and draw them.
- Never make numbers up. If you can't get the data, ask.

## 4. How

1. Call `image_guide` with `kind` and `deck` (the deck's id; or `template` to use a template's look). It returns `guide` (that kind's data fields and a sample), `script`, script_name (`draw.mjs`) and expires_in_seconds (call it again after that).
2. Work in a new, empty folder with Node 18 or later: `npm init -y && npm install --no-save playwright@1.62.0`. Save `script` there as `draw.mjs`, word for word: a shortened copy loses the checks and the messages in section 6.
3. Write the picture file, such as `rates.json`, from the kind's sample: `{ "kind": "line", "slot": "image", "surface": "light", "data": { ... } }`. `surface` is `light` (default) or `dark`, as the slide's. A screenshot named in the data (`image`) is a file beside the JSON file.
4. Run `node draw.mjs rates.json` (more files may follow). It draws on your computer, saves `rates.png` beside each file at 2x, and prints `{ drawn: [{ file, picture, width, height }], failed: [{ file, error }] }`. It exits with 1 if any file failed. Nothing is sent anywhere.
5. Open the picture and look at it. Every label readable, nothing cut off, the highlight is what the headline says, the numbers are yours. If not, fix the JSON and run it again.
6. Upload the PNG with `upload_images`, sending the header `Content-Type: image/png`, and put its id in an image slot with real `alt` text. Leave `frame` out: the picture is drawn to sit on its card. In a local preview (`try_page`), don't upload: put the file beside `slides.json` and use its file name as the image.

The picture is saved under the JSON file's name, so an image must not share a name with any JSON file in the run.

Alt text says what the picture shows, with the numbers: "Line chart of services migrated, July to December: 12% rising to 71%, behind a plan that reaches 80%". For code, say what the code does.

## 5. Sizes

Give `slot` as the template's layout allows. Sizes are slide pixels on the 1920 by 1080 slide.

| `slot` | Layout and field | Size |
|---|---|---|
| `image` | `image` layout, `image`, picture under the headline | 1680 × 580 |
| `image-points` | `image` layout, `image`, with `points` | 936 × 580 |
| `image-right` | `image` layout, `image`, with `position` `right`, with or without `points` | 856 × 840 |
| `column` | `two-column` layout, `left.image` or `right.image` | 820 × 620 |

`image` is the widest. If a picture is refused as too much, a wider slot may take it.

If the template allows no image slot, tell the person. Don't work around it.

## 6. When it is refused

The error is in `failed[].error`. Fix it and run again.

- **Bad data.** The message names the field: `data.rows[2].label: at most 24 characters`, `kind: no picture called "pie"`, `slot: use one of image, image-points, image-right, column`, `surface: use "light" or "dark"`, `The picture file is not JSON`. Fix that field. The kind's guide lists the limits.
- **Too much for this picture.** `data.spans: too many for this picture`, `data.text: too much code for this picture: 3 lines, longest 107 characters`. Send less data, use a wider slot, or choose another kind.
- **Text that doesn't fit.** `Too much for this picture: "Northwind checkout la" doesn't fit. Use fewer or shorter entries, or a larger slot.` Shorten the text it quotes, or use a larger slot.
- **Images.** `images: "shot.png" is not beside rates.json` (put the file there), `must be a file name with no folder`, `must be a png, jpg, jpeg or webp file`, `is too small to show` (use a larger screenshot).
- **A name clash.** `images: "rates.png" would be overwritten by the finished picture. Rename rates.json.` Rename the JSON file, never the screenshot. The same for the finished picture of another file in the run. The other files then say `Not drawn: nothing in this run was drawn, because of the images error on another file. Fix that first.`
- **No browser.** The script uses a Chrome, Edge or Chromium already on the computer, and otherwise downloads one. If it says `Could not download a browser.`, run `npx -y playwright@1.62.0 install --only-shell chromium` and try again.
- **Slow.** `The picture did not finish drawing in 60 seconds`: use less data.
