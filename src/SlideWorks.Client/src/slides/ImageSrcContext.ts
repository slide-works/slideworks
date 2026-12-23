import { createContext, useContext } from 'react';

// Where a slide's uploaded image is read from, by the name in its image slot. By default that is the deck's image
// (L9); the draft render page gives its own files, which never leave the computer.
export const ImageSrcContext = createContext<(image: string) => string>(
  (image) => `/api/images/${encodeURIComponent(image)}`,
);

export function useImageSrc(): (image: string) => string {
  return useContext(ImageSrcContext);
}
