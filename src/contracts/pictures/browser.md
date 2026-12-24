# browser

For a screenshot of a web page in a browser window, with numbered dots on the parts to talk about and the numbered notes beside it (or under it in a narrow slot). Use it for "look at this part of the page", not to show a whole page.

## Data

| Field | Type | Notes |
|---|---|---|
| `image` | file name of a `.png`, `.jpg`, `.jpeg` or `.webp` beside the JSON file | The screenshot. Drawn whole: never stretched, never cropped, and never larger than its own pixels at 2x. A name with a folder is refused. |
| `alt` | text, at most 160 characters | What the screenshot shows, for someone who cannot see it. Also the picture's accessible name. |
| `address` | text, at most 60 characters | Optional. Shown in the window's address bar, such as `harbour.example/stays`. |
| `notes` | list of 1 to 5 | Optional. Each is a numbered dot on the screenshot and a numbered text beside it, in order. |
| `notes[].x` | number, 0 to 100 | Where the dot goes, as a percentage of the screenshot's width from the left. A dot is kept whole inside the picture. Dots that would touch are moved apart, in the order of their places (left to right, or top to bottom, and notes on one place in the order of their numbers), at least 4 px apart; a dot that is moved far from its place gets a thin line to a small mark at the place it names. |
| `notes[].y` | number, 0 to 100 | The same from the top, as a percentage of its height. |
| `notes[].text` | text, at most 60 characters | What to say about that part. |

Save the screenshot without transparency: it is drawn as it is, on the window's own ground, so transparent parts show that ground and dark text on them can be unreadable on a dark slide. A screenshot under 160 px on a side is refused: `images: "shot.png" is too small to show (640x64): use one at least 160 px on each side`. When the numbers cannot be laid apart on the screenshot as it is drawn (five notes down a short crop), it is refused: `data.notes: the numbers don't fit apart on this screenshot: use fewer notes or a taller crop`.

Crop the screenshot to the part that matters before you draw it. The picture is drawn at 2x, so a screenshot is shown at half its own size at most, and when a whole page is squeezed into the slot its text is too small to read: a screenshot whose text would show under about 20 px cannot be checked, so it is on you to crop it. A very tall page makes a narrow window, and a very wide one a short window. In the slots beside the points and in the column the notes sit under the window and the window gets what is left; the screenshot is never under 240 px high, so five long notes there are refused as too much for the picture. Use fewer or shorter notes, or the full-width slot.

Every note is also in the picture's words for a screen reader.

## Sample

```json
{
  "kind": "browser",
  "slot": "image",
  "surface": "light",
  "data": {
    "image": "harbour-stays.png",
    "alt": "The Harbour stays page: a search bar, filter chips and a grid of three stays",
    "address": "harbour.example/stays",
    "notes": [
      { "x": 62, "y": 15, "text": "One search bar" },
      { "x": 14, "y": 33, "text": "Total price first" },
      { "x": 24, "y": 58, "text": "Rates in 40 ms" }
    ]
  }
}
```
