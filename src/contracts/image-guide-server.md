## 4. How

1. Call `image_guide` with `kind`. It returns `guide` (that kind's data fields and a sample) and `upload_url`, the address for screenshot files.
2. Write the picture object from the kind's sample: `{ "kind": "line", "slot": "image", "surface": "light", "data": { ... } }`. `surface` is `light` (default) or `dark`, as the slide's.
3. Send each screenshot the data names (`image`) to the address, one command each, such as `curl --fail-with-body -T shot.png "<upload_url>/shot.png"`. In the address, write the file name URL-escaped (a space is %20). The address works for 60 minutes; call `image_guide` with `kind` again for a new one.
4. Call `image_guide` again with `picture`, the object from step 2, and `deck` (the deck's id; or `template` to use a template's look). It returns `id`, `width`, `height`, `expires_in_seconds` and the picture.
5. Look at it. Every label readable, nothing cut off, the highlight is what the headline says, the numbers are yours. If not, fix the data and call again.
6. Put the `id` in an image slot of a slide or a page preview, with real `alt` text. It is kept for 24 hours until a slide uses it. It belongs to the first deck that uses it; for another deck, draw it again. Leave `frame` out: the picture is drawn to sit on its card.

Alt text says what the picture shows, with the numbers: "Line chart of services migrated, July to December: 12% rising to 71%, behind a plan that reaches 80%". For code, say what the code does.

## 6. When it is refused

The answer says what is wrong. Fix it and call again.

- **Bad data.** The message names the field: `data.rows[2].label: at most 24 characters`, `kind: no picture called "pie"`, `slot: use one of image, image-points, image-right, column`, `surface: use "light" or "dark"`. Fix that field. The kind's guide lists the limits.
- **Too much for this picture.** `data.spans: too many for this picture`, `data.text: too much code for this picture: 3 lines, longest 107 characters`. Send less data, use a wider slot, or choose another kind.
- **Text that doesn't fit.** `Too much for this picture: "Northwind checkout la" doesn't fit. Use fewer or shorter entries, or a larger slot.` Shorten the text it quotes, or use a larger slot.
- **Images.** `images: "shot.png" wasn't uploaded. Send it to the image address, then call image_guide again.`, `must be a file name with no folder`, `must be a png, jpg, jpeg or webp file`, `is too small to show` (use a larger screenshot).
- **Two kinds.** `kind: the picture says "line"`: `kind` and `picture.kind` differ. Send one of them, or make them the same.
- **Busy.** `The server is busy drawing other previews. Call image_guide again in a minute.` Wait, then call again.
- **Slow.** `The picture wasn't drawn. Call image_guide again with the same picture.` or `The picture took too long to draw.`: call again, then use less data.
- **No drawing.** `The server couldn't draw the picture. Tell the person, and don't install a browser.`
