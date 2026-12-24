import { useRef } from 'react';
import { nearestPassing } from '../../templates/editor/contrast';
import { useDrawTokens } from '../../drawings/tokens';
import {
  CAPTION_GAP,
  CAPTION_LINE,
  CAPTION_SIZE,
  GAP,
  INSET,
  RING,
  BEZEL,
  layoutPhones,
} from './phones/layout';
import { tooSmall } from './screens/fitImage';
import { Refused } from './screens/Refused';
import { useImageSizes } from './screens/useImageSize';
import { SR_ONLY } from './screens/words';
import type { DrawProps, PictureKind } from '../types';

type Screen = { image: string; alt: string; caption?: string };
export type PhonesData = { screens: Screen[]; highlight?: number };

const inWords = ({ screens, highlight }: PhonesData) =>
  `${screens.length} phone ${screens.length === 1 ? 'screen' : 'screens'}. ` +
  screens
    .map(
      (screen, index) =>
        `Screen ${index + 1}${highlight === index + 1 ? ' (highlighted)' : ''}: ${screen.alt}` +
        (screen.caption === undefined ? '' : `. Caption: ${screen.caption}`),
    )
    .join('. ');

function Draw({ data, width, height, tone, imageSrc }: DrawProps<PhonesData>) {
  const { screens, highlight } = data;
  const ref = useRef<HTMLElement>(null);
  const tokens = useDrawTokens(ref, tone);
  const sources = screens.map((screen) => imageSrc(screen.image));
  const loaded = useImageSizes(sources);
  const failed = loaded.findIndex((entry) => entry.state === 'failed');
  const ready = loaded.every((entry) => entry.state === 'done') && tokens !== undefined;
  const common = {
    ref,
    'aria-label': `${screens.length} phone ${screens.length === 1 ? 'screen' : 'screens'}`,
    className: 'm-0',
    style: { width, height },
  };
  const label = common['aria-label'];
  if (failed >= 0)
    return (
      <Refused
        label={label}
        reason={`images: "${screens[failed]!.image}" can't be read`}
        width={width}
        height={height}
      />
    );
  if (!ready) return <figure {...common} data-drawing="pending" />;
  for (const [index, entry] of loaded.entries()) {
    const small = entry.state === 'done' ? tooSmall(screens[index]!.image, entry.size) : undefined;
    if (small !== undefined)
      return <Refused label={label} reason={small} width={width} height={height} />;
  }
  const layout = layoutPhones({
    width,
    height,
    captions: screens.map((screen) => screen.caption),
    naturals: loaded.map((entry) =>
      entry.state === 'done' ? entry.size : { width: 1, height: 1 },
    ),
  });
  // The highlighted caption is in the accent, moved only as far as reading on the card needs.
  const accentInk = nearestPassing(tokens.accent, tokens.card, 4.5) ?? tokens.accent;
  return (
    <figure
      {...common}
      data-drawing="done"
      className="m-0 flex items-start justify-center"
      style={{
        width,
        height,
        padding: INSET,
        boxSizing: 'border-box',
        gap: GAP,
        fontFamily: 'var(--sw-font-body)',
        color: 'var(--sw-ink)',
      }}
    >
      {screens.map((screen, index) => {
        const lit = highlight === index + 1;
        const image = layout.images[index]!;
        return (
          <figure
            key={index}
            data-testid="phone"
            data-highlighted={lit ? '' : undefined}
            className="m-0 flex flex-col items-center"
            style={{ width: layout.cell, flex: 'none' }}
          >
            <div
              data-fit="phone"
              style={{
                margin: RING,
                width: layout.phone.width,
                height: layout.phone.height,
                boxSizing: 'border-box',
                padding: BEZEL,
                background: 'var(--sw-night)',
                borderRadius: Math.round(layout.phone.width * 0.16),
                // A thin ring in the night line keeps the bezel visible when the card is as dark as it is.
                boxShadow: `${lit ? `0 0 0 ${RING}px ${tokens.accent}, ` : ''}inset 0 0 0 2px var(--sw-night-line), var(--sw-lift)`,
              }}
            >
              <div
                className="flex items-center justify-center"
                style={{
                  width: layout.screen.width,
                  height: layout.screen.height,
                  background: 'var(--sw-chip)',
                  borderRadius: Math.round(layout.phone.width * 0.16) - BEZEL,
                  overflow: 'hidden',
                }}
              >
                <img
                  src={sources[index]}
                  alt={screen.alt}
                  width={image.width}
                  height={image.height}
                  style={{ display: 'block', width: image.width, height: image.height }}
                />
              </div>
            </div>
            {screen.caption !== undefined && (
              <figcaption
                style={{
                  marginTop: CAPTION_GAP - RING,
                  width: layout.cell,
                  textAlign: 'center',
                  fontSize: CAPTION_SIZE,
                  lineHeight: CAPTION_LINE,
                  fontWeight: lit ? 700 : 600,
                  color: lit ? accentInk : 'var(--sw-ink)',
                  overflowWrap: 'anywhere',
                }}
              >
                {screen.caption}
              </figcaption>
            )}
          </figure>
        );
      })}
      <figcaption style={SR_ONLY}>{inWords(data)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<PhonesData> = {
  name: 'phones',
  check(data, c) {
    const rule = c.object({
      screens: c.list(
        1,
        3,
        c.object({ image: c.image, alt: c.text(160), caption: c.optional(c.text(32)) }),
      ),
      highlight: c.optional(c.whole(1, 3)),
    });
    const read = c.run(rule, data);
    if (read === undefined) return undefined;
    if (read.highlight !== undefined && read.highlight > read.screens.length)
      c.fail('data.highlight', `at most ${read.screens.length} (the number of screens)`);
    return c.ok() ? read : undefined;
  },
  Draw,
};
