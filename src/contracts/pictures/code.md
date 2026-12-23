# code

For a code sample in a window, with highlighted lines, or the same code before and after side by side. **Use the `code` layout first** when the template allows it: it is native, steps through the lit lines and takes no picture. Use this picture when it does not, such as a code window beside text or in a column.

## Data

| Field | Type | Notes |
|---|---|---|
| `text` | code, 1 to 12 lines, spaces not tabs | Leading spaces are kept. Separate lines with `\n`. |
| `language` | one of `csharp`, `typescript`, `javascript`, `tsx`, `json`, `yaml`, `sql`, `bash`, `python`, `go`, `java`, `kotlin`, `scala`, `swift`, `rust`, `html`, `css`, `text` | `text` is not coloured. |
| `file` | code, 1 line, at most 60 characters | Optional. Shown at the left of the window's bar. |
| `label` | text, at most 24 characters | Optional. Shown before the file name, such as `Before`. |
| `added` | list of 1 to 12 line numbers | Optional. Lines drawn as added, in the good colour with a `+`. Line 1 is the first line. |
| `removed` | list of 1 to 12 line numbers | Optional. Lines drawn as removed, in the bad colour with a `-`. |
| `after` | the same as above (`text`, `language`, `file`, `label`, `added`, `removed`) | Optional. Makes it before and after: the data above is the before, `after` is drawn beside it. |
| `focus` | list of 1 to 5 of `{ "from", "to" }` | Optional. Lines to light up (1 is the first line, `to` at least `from`); the other lines dim. Not allowed with `after`. |

A line number past the last line is refused: `data.added[0]: at most 5 (the number of lines)`.

How much fits is the same as in the layout: the type is at most 32 px and never under 24 px, so the most is 12 lines, 110 characters across (50 each side for before and after; a Chinese or Japanese character counts as two). More is refused, as `data.text: too much code for this picture: 13 lines, longest 40 characters`: cut it to the lines that make the point. The slots beside the points and in the column are narrower than the image slot, so less fits there: code that does not fit is refused when the picture is drawn.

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
