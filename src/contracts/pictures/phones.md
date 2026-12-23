# phones

For one to three screens of an app, each in the same plain phone frame, side by side. Use it for before and after, or for the steps of a flow. The frame has no maker's logo and no notch.

## Data

| Field | Type | Notes |
|---|---|---|
| `screens` | list of 1 to 3 | The phones, left to right. |
| `screens[].image` | file name of a `.png`, `.jpg`, `.jpeg` or `.webp` beside the JSON file | The screenshot. A screenshot of another shape than the phone's is fitted whole inside the screen, never stretched and never cropped, and never larger than its own pixels at 2x. |
| `screens[].alt` | text, at most 160 characters | What the screen shows, for someone who cannot see it. |
| `screens[].caption` | text, at most 32 characters | Optional. Under the phone. |
| `highlight` | whole number, 1 to 3 | Optional. The screen to point at: it gets a ring in the accent colour and a bold caption. At most the number of screens. |

Take the screenshots at the phone's own size, and crop away what does not matter: the phones are narrow, and a screenshot whose text would show under about 20 px cannot be checked.

The screens, their captions and the highlighted one are also in the picture's words for a screen reader.

## Sample

```json
{
  "kind": "phones",
  "slot": "image",
  "surface": "light",
  "data": {
    "screens": [
      { "image": "harbour-details.png", "alt": "A form with nine empty fields", "caption": "Before: 9 fields" },
      { "image": "harbour-pay.png", "alt": "A booking summary with one Pay button", "caption": "After: 1 tap" }
    ],
    "highlight": 2
  }
}
```
