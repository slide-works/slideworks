# api

For an API call: a request and its response side by side. The method and the status are coloured and the status number is always shown.

## Data

| Field | Type | Notes |
|---|---|---|
| `method` | one of `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | Drawn in the accent. |
| `path` | text, at most 80 characters | The request path, such as `/v2/rates`. |
| `request` | text, at most 600 characters, with line breaks (`\n`) | Optional. The body sent. Not allowed with `GET`. |
| `status` | whole number, 100 to 599 | Always drawn as its number. 2xx is good, 3xx and 4xx warn, 5xx bad. |
| `response` | text, at most 900 characters, with line breaks (`\n`) | The body that came back. |
| `note` | text, at most 80 characters | Optional. A short remark beside the response, such as the time it took. |

Both bodies are drawn in one size, the largest from 32 px down to 20 px at which both fit their card, so short bodies are drawn large. A body that does not fit even at 20 px is refused: cut it to the lines that make the point.

## Sample

```json
{
  "kind": "api",
  "slot": "image",
  "surface": "light",
  "data": {
    "method": "POST",
    "path": "/v2/rates",
    "request": "{\n  \"stay\": \"harbour-loft\",\n  \"nights\": 3,\n  \"guests\": 2\n}",
    "status": 200,
    "response": "{\n  \"total\": 406.00,\n  \"perNight\": 128.00,\n  \"currency\": \"EUR\",\n  \"source\": \"cache\"\n}",
    "note": "41 ms"
  }
}
```
