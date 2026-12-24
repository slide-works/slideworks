import type { LookView } from '../api/types';
import { drawingsSettled } from '../drawings/settled';
import { fontsSettled } from '../look/fontsSettled';
import { imagesLoaded, nextFrame } from '../look/imagesLoaded';
import { misfit } from './fits';

// What a picture waits for before it is measured, then the measure: fonts, images, async drawings, and the fonts once
// more. A drawing that places its text after it has settled (a diagram laid out by a worker) sets it in whatever font is
// loaded at that moment, and the fit check would measure the fallback's widths. Resolves with misfit's sentence, or
// undefined when the picture fits; rejects with the reason when an image or a drawing failed.
export async function settlePicture(
  element: HTMLElement,
  look: LookView,
): Promise<string | undefined> {
  await nextFrame();
  await fontsSettled(look);
  await imagesLoaded(element);
  await drawingsSettled(element);
  await nextFrame();
  await fontsSettled(look);
  return misfit(element);
}
