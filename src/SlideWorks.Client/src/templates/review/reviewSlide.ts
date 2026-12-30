// How a layout under review is drawn: one slide of it, in the look its template's draft describes.
import type { LookView } from '../../api/types';
import type { RenderableSlide } from '../../slides/SlideRenderer';
import type { SlideDeck } from '../../slides/slots';
import { BASE_PALETTE } from '../editor/basePalette';
import { lookFromManifest } from '../editor/preview/lookFromManifest';
import type { LayoutReviewView, TemplateAsset, TemplateManifest } from '../types';

export const reviewLook = (
  draft: { manifest: TemplateManifest; assets: readonly TemplateAsset[] },
  review: LayoutReviewView,
): LookView => ({
  ...lookFromManifest(draft.manifest, draft.assets, BASE_PALETTE),
  customLayouts: [review.layout],
});

export const reviewDeck = (look: LookView): SlideDeck => ({
  title: '',
  author: null,
  parts: [],
  look,
  deepDives: [],
});

export const reviewSlide = ({
  name,
  steps,
  slots,
  surface,
}: {
  name: string;
  steps: number;
  slots: LayoutReviewView['sample'];
  surface?: 'dark';
}): RenderableSlide =>
  ({
    number: 1,
    layout: name,
    part: null,
    deepDive: false,
    surface: surface ?? null,
    steps,
    slots,
  }) as unknown as RenderableSlide;
