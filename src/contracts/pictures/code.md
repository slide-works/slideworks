# code

For a code sample in a window, with highlighted lines, or the same code before and after side by side. **Use the `code` layout first** when the template allows it: it is native, steps through the lit lines and takes no picture. Use this picture when it does not, such as a code window beside text or in a column.

## Data

| Field | Type | Notes |
|---|---|---|
| `text` | code, 1 to 12 lines, spaces not tabs | Leading spaces are kept. Separate lines with `\n`. |
| `language` | one of `csharp`, `typescript`, `javascript`, `tsx`, `json`, `yaml`, `sql`, `bash`, `python`, `go`, `java`, `kotlin`, `scala`, `swift`, `rust`, `html`, `css`, `text` | `text` is not coloured. |
| `file` | code, 1 line, at most 60 characters | Optional. Shown at the left of the window's bar, where it has less room than 60 characters (see below). |
| `label` | text, at most 24 characters | Optional. Shown before the file name, such as `Before`. |
| `added` | list of 1 to 12 line numbers | Optional. Lines drawn as added, in the good colour with a `+`. Line 1 is the first line. |
| `removed` | list of 1 to 12 line numbers | Optional. Lines drawn as removed, in the bad colour with a `-`. |
| `after` | the same as above (`text`, `language`, `file`, `label`, `added`, `removed`) | Optional. Makes it before and after: the data above is the before, `after` is drawn beside it. |
| `focus` | list of 1 to 5 of `{ "from", "to" }` | Optional. Lines to light up (1 is the first line, `to` at least `from`); the other lines dim. Not allowed with `after`. |

A line number past the last line is refused: `data.added[0]: at most 5 (the number of lines)`.

How much fits: the type is never under 24 px, the window keeps 24 px free at each side of the picture, and a Chinese or Japanese character counts as two columns. At most 12 lines go in every slot, and the longest line (in characters, at 24 px) is:

| Slot | One window | Before and after, each side |
|---|---|---|
| `image` | 106 | 48 |
| `image-points` | 55 | 22 |
| `image-right` | 49 | 19 |
| `column` | 46 | 18 |

More than the slot holds is refused as `data.text: too much code for this picture: 3 lines, longest 107 characters` (`data.after.text` for the after side): cut the code to the lines that make the point. The refusal in `image` comes when the file is checked; a tighter slot refuses when the picture is drawn, in the same words. The 110 characters of the code layout do not fit here, because of the 24 px at each side.

The bar of a window holds its label, file and the language's name. The language's name is left out, on both windows, when the label leaves no room for it (it stays in the words for a screen reader): before and after in the `column` with the label `Before` and TypeScript loses it. A `file` is cut when it does not fit and the picture is then refused, so keep it short: about 27 characters beside a label in each window of a before and after in `image`, about 40 in one window in the `column`, and in a before and after in the `column` leave the file out.

The window is light on a light slide and dark on a dark one, following the slide's real colour, so the dark Midnight palette gets the dark window. The code, the lines added and removed and the lines lit are also in the picture's words for a screen reader.

## Sample

```json
{
  "kind": "code",
  "slot": "image",
  "surface": "light",
  "data": {
    "text": "public async Task<Rate> GetRateAsync(int hotelId, Stay stay)\n{\n    var key = Key(hotelId, stay);\n    if (_cache.TryGetValue(key, out Rate? cached)) return cached;\n\n    var quote = await _supplier.QuoteAsync(hotelId, stay);\n    _cache.Set(key, quote, TimeSpan.FromMinutes(5));\n    return quote;\n}",
    "language": "csharp",
    "file": "RateService.cs",
    "focus": [{ "from": 6, "to": 7 }]
  }
}
```
