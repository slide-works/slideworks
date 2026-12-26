Surface: light. Steps: none.

## pin

Pin on image slide: each person drops one pin on a picture on their phone while the deck is live. Use it when the answer is a place, such as the part of a screen or a diagram that causes the most trouble. Upload the picture with upload_image first. Settings (when results show, when it opens, a time limit in seconds) go on add_slide's poll object, or later with update_poll. They are never slots.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `question` | text | yes | up to 120 chars |  |
| `image` | image `{image, alt}` | yes |  | The picture people put their pin on. To draw one, take the size of image_guide's slot `image` |
| `image.image` | text | yes | up to 64 chars | The image id that upload_image returned |
| `image.alt` | text | yes | up to 500 chars | What the image shows, for screen readers |
