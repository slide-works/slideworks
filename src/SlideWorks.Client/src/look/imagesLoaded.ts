// The image's id, the last segment of its /api/images/{id} path (L9).
function imageIdOf(image: HTMLImageElement): string {
  const src = image.getAttribute('src') ?? '';
  return new URL(src, window.location.href).pathname.split('/').pop() ?? src;
}

// Resolves once every image under root has loaded; rejects with the first
// image that fails.
export function imagesLoaded(root: HTMLElement): Promise<void> {
  const images = Array.from(root.querySelectorAll('img'));
  return Promise.all(
    images.map(
      (image) =>
        new Promise<void>((resolve, reject) => {
          const failed = () => reject(new Error(`Rendering failed: image ${imageIdOf(image)}`));
          if (image.complete) {
            if (image.naturalWidth > 0) resolve();
            else failed();
            return;
          }
          image.addEventListener('load', () => resolve(), { once: true });
          image.addEventListener('error', failed, { once: true });
        }),
    ),
  ).then(() => undefined);
}

// One animation frame, so the fonts a slide uses have started loading before document.fonts.ready is read.
export const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
