import { useState } from 'react';
import { useT } from '../../i18n/useT';
import { pickedAloud } from '../texts';
import type { Wheel } from '../types';
import { useSpin } from '../useSpin';

// The wheel on screen, the slide it is on and whether it is turning.
export type WheelReading = {
  slide: number | undefined;
  wheel: Wheel | undefined;
  spinning: boolean;
};

// watching is the spin this page has while it is running. said is what was read out, kept as said, and the pick it is
// about.
export type Announcement = {
  watching: { id: number; slide: number | undefined } | null;
  said: { slide: number | undefined; index: number; words: string } | null;
};

export const NOTHING_SAID: Announcement = { watching: null, said: null };

// One reading further, or kept itself when it changes nothing.
// - A spin seen running is watched, and takes away older words, so that the same name is read out again.
// - It is said when its wheel stands, under the same slide: as the spin it was, or with no spin left. Saying it ends
//   the watch, so a spin.id is said once.
// - A wheel that goes away, or another slide's, ends the watch with nothing said.
// - Words said are never made again, so a language switch doesn't repeat them. Another pick takes them away.
export function announcementStep(
  kept: Announcement,
  { slide, wheel, spinning }: WheelReading,
  say: (name: string) => string,
): Announcement {
  const { watching, said } = kept;
  if (spinning && wheel?.spin) {
    const { id } = wheel.spin;
    if (watching?.id === id && watching.slide === slide && said === null) return kept;
    return { watching: { id, slide }, said: null };
  }
  const last = wheel?.last;
  if (
    watching &&
    last &&
    watching.slide === slide &&
    (wheel.spin?.id ?? watching.id) === watching.id
  )
    return { watching: null, said: { slide, index: last.index, words: say(last.name) } };
  const stale = said !== null && (said.slide !== slide || said.index !== last?.index);
  if (!watching && !stale) return kept;
  return { watching: null, said: stale ? null : said };
}

// What a screen reader is told as a spin lands (C11), '' until then. A page opened once the wheel stands is told
// nothing, as it never had the spin while it ran.
export function useWheelAnnouncement(wheel: Wheel | undefined, slide: number | undefined): string {
  const t = useT();
  const { spinning } = useSpin(wheel);
  const [kept, setKept] = useState(NOTHING_SAID);
  const next = announcementStep(kept, { slide, wheel, spinning }, (name) => pickedAloud(t, name));
  if (next !== kept) setKept(next);
  return next.said?.words ?? '';
}
