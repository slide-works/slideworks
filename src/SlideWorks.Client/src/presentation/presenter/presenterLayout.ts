import { useSyncExternalStore } from 'react';
import { PHONE_QUERY } from '../../platform/usePhone';

// Who gets the presenter window's touch layout, and the page classes that go with it.

// Which way up a tablet is, or a foldable half open with the fold across it, or null: a mouse, or a phone that opened
// the window anyway.
export type PresenterTablet = 'upright' | 'sideways' | 'halfOpen' | null;

const COARSE = '(pointer: coarse)';
const SIDEWAYS = '(orientation: landscape)';
// Only some browsers report a fold; in the others a half-open screen is an ordinary tablet.
const FOLD_ACROSS = '(vertical-viewport-segments: 2)';

const matches = (query: string) => window.matchMedia(query).matches;

// A tablet is a touch screen that is not a phone, so no size falls between the two.
function read(): PresenterTablet {
  if (!matches(COARSE) || matches(PHONE_QUERY)) return null;
  if (matches(FOLD_ACROSS)) return 'halfOpen';
  return matches(SIDEWAYS) ? 'sideways' : 'upright';
}

function subscribe(changed: () => void) {
  const queries = [COARSE, PHONE_QUERY, SIDEWAYS, FOLD_ACROSS].map((query) =>
    window.matchMedia(query),
  );
  for (const query of queries) query.addEventListener('change', changed);
  return () => {
    for (const query of queries) query.removeEventListener('change', changed);
  };
}

// Follows the screen as it turns or folds.
export const usePresenterTablet = () => useSyncExternalStore(subscribe, read);

const MOUSE_PAGE = 'flex min-h-dvh flex-col bg-[#0a0e16] text-[13px] text-[#e2e8f0] outline-none';
// The page never scrolls: notes and an open panel scroll inside their own boxes.
const TABLET_PAGE =
  'flex h-dvh flex-col overflow-hidden bg-[#0a0e16] text-[13px] text-[#e2e8f0] outline-none';

// Half open, the grid comes first, so its upper row is the upper half of the screen. The top bar, the lines under it and
// the bottom bar follow. Only what is seen moves: the reading and Tab order stay. --fold-upper is the height of the upper
// half, --fold-lower where the lower one begins.
const HALF_OPEN_PAGE = `${TABLET_PAGE} [--fold-upper:env(viewport-segment-height_0_0,50dvh)] [--fold-lower:env(viewport-segment-top_0_1,50dvh)] [&>header]:order-1 [&>header]:border-t [&>[data-under-bar]]:order-1 [&>p]:order-1 [&>nav]:order-1`;

// The classes of the page's outer element.
export function presenterPageClass(tablet: PresenterTablet): string {
  switch (tablet) {
    case null:
      return MOUSE_PAGE;
    case 'upright':
    case 'sideways':
      return TABLET_PAGE;
    case 'halfOpen':
      return HALF_OPEN_PAGE;
  }
}

// Where each part of the window goes, as the classes of PresenterGrid's elements. The elements are the same for every
// screen, so nothing is mounted anew when it turns, folds or a panel opens.
export type PresenterGridClasses = {
  // The room between the bars, and the grid in it.
  box: string;
  grid: string;
  now: string;
  // What is next and the panels share this one with a mouse. On a tablet each has a place of its own in the grid.
  side: string;
  next: string;
  // Next is one row, a small picture beside the words.
  nextRow: boolean;
  panels: string;
  notes: string;
};

// The window's two columns with a mouse. With a panel open the notes go under the slide, so they stay on screen.
function mouseGrid(panel: boolean): PresenterGridClasses {
  return {
    box: 'contents',
    grid: 'relative grid flex-1 content-start gap-4 p-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:content-stretch',
    now: `grid min-w-0 lg:col-start-1 lg:row-start-1 ${panel ? '' : 'lg:row-span-2'}`,
    side: `flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1 ${panel ? 'lg:row-span-2' : ''}`,
    next: 'contents',
    nextRow: false,
    panels: 'contents',
    notes: `flex min-w-0 flex-col lg:row-start-2 ${panel ? 'lg:col-start-1' : 'lg:col-start-2'}`,
  };
}

// The box is measured by Now (sideways), so Now can give up width when a message line takes some of the height.
// What lies over the grid (the overview) is placed in this box.
// A room under 17rem high is a short screen with large text: there the gaps and paddings stay small.
const TABLET_BOX = 'relative flex min-h-0 flex-1 flex-col overflow-hidden [container:room/size]';
const TABLET_GRID =
  'grid min-h-0 flex-1 gap-3 overflow-hidden p-3 [@container_room_(max-height:17rem)]:gap-[8px] [@container_room_(max-height:17rem)]:p-[8px]';
const NOW =
  'grid min-w-0 content-start [grid-area:now] [@container_room_(max-height:17rem)]:*:gap-[4px]';
const NEXT =
  'group/next min-w-0 [grid-area:next] [@container_room_(max-height:17rem)]:*:gap-y-[8px]';
// Under another panel the questions' heading is as high as the button stuck to the top of the box (PANEL_OPEN), which
// then stands beside it and covers neither the heading nor what is under it.
const PANELS =
  'flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto [overflow-anchor:none] [grid-area:panel] [&>section:not(.sr-only)~[data-testid=qa-panel]>h2]:flex [&>section:not(.sr-only)~[data-testid=qa-panel]>h2]:min-h-11 [&>section:not(.sr-only)~[data-testid=qa-panel]>h2]:items-center';

// The button back to an open poll or answers, at the top right of the panels' box; for a panel below the box, at its
// bottom right. Its row has no height, and takes back the gap beside it.
const PANEL_BUTTON =
  'absolute right-0 inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-1.5 rounded-md border border-[#334155] bg-[#1e293b] px-3 font-semibold whitespace-nowrap text-white shadow-lg focus-visible:outline-2 focus-visible:outline-[#93a8ff]';
export const PANEL_OPEN = {
  row: 'sticky top-0 z-10 -mb-3 h-0 shrink-0',
  button: `${PANEL_BUTTON} top-0`,
  rowBelow: 'sticky bottom-0 z-10 -mt-3 h-0 shrink-0',
  buttonBelow: `${PANEL_BUTTON} bottom-0`,
};
const NOTES =
  'flex min-h-0 min-w-0 flex-col [grid-area:notes] [@container_room_(max-height:17rem)]:*:gap-[4px] [@container_room_(max-height:17rem)]:[&_[data-testid=presenter-notes-body]]:py-[12px]';
// A cell that has a height of its own, and a 16:9 picture in it that is no higher than the cell. The rem are the
// heading and the lines around the picture.
const NOW_FITS =
  'min-h-0 [container-type:size] *:mx-auto *:w-full *:max-w-[calc((100cqh-3.5rem)*16/9)]';
const NEXT_SIZED =
  'min-h-0 [container-type:size] *:mx-auto *:w-full *:max-w-[calc((100cqh-4rem)*16/9)]';
// A cell too low for a picture worth seeing keeps the heading and the note only. Half open, a smaller one still helps:
// in a low cell there only the picture gives up width, so that the heading and the note keep to one line each.
const NEXT_FITS = `${NEXT_SIZED} [@container(max-height:9rem)]:*:max-w-full [@container(max-height:9rem)]:[&>section>div]:hidden`;
const NEXT_FITS_HALF_OPEN = `${NEXT_SIZED} [@container(max-height:9rem)]:*:max-w-full [@container(max-height:9rem)]:[&>section>div]:mx-auto [@container(max-height:9rem)]:[&>section>div]:w-full [@container(max-height:9rem)]:[&>section>div]:max-w-[calc((100cqh-4rem)*16/9)] [@container(max-height:6rem)]:[&>section>div]:hidden`;
// With large text on a short screen an open panel would have next to no height: Now and Next keep their headings only.
const HEADING_ONLY = '[@container_room_(max-height:14rem)]:[&>section>:not(h2)]:hidden';

// Upright: Now at 60% and Next at 40%, the notes below, a panel in the right half of the notes' row. Three columns,
// 5 + 1 + 4, give both splits.
function uprightGrid(notes: boolean, panel: boolean): PresenterGridClasses {
  const columns = 'grid-cols-[minmax(0,5fr)_minmax(0,1fr)_minmax(0,4fr)]';
  const rows = 'grid-rows-[auto_minmax(0,1fr)]';
  const areas = notes
    ? panel
      ? "[grid-template-areas:'now_now_next'_'notes_panel_panel']"
      : "[grid-template-areas:'now_now_next'_'notes_notes_notes']"
    : panel
      ? "[grid-template-areas:'now_now_now'_'next_panel_panel']"
      : "[grid-template-areas:'now_now_now'_'next_._.']";
  return {
    box: TABLET_BOX,
    grid: `${TABLET_GRID} ${columns} ${rows} ${areas}`,
    now: NOW,
    side: 'contents',
    next: notes ? NEXT : `${NEXT} ${NEXT_FITS}`,
    nextRow: false,
    panels: panel ? PANELS : 'contents',
    notes: NOTES,
  };
}

// Sideways with the notes: they take the right half. Now is at the full width of the left half with Next in a row under
// it; with a panel open the two stand side by side and the panel is below them.
function sidewaysGrid(panel: boolean): PresenterGridClasses {
  const columns = 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]';
  const rows = 'grid-rows-[auto_minmax(0,1fr)]';
  const areas = panel
    ? "[grid-template-areas:'now_next_notes'_'panel_panel_notes']"
    : "[grid-template-areas:'now_now_notes'_'next_next_notes']";
  return {
    box: TABLET_BOX,
    grid: `${TABLET_GRID} ${columns} ${rows} ${areas}`,
    // Without a panel, 8.5rem of the height stays for Now's own lines, the gaps and Next's label and note. With large
    // text on a short screen they need 144 px, but the picture keeps 200 px of width before Next's note keeps its room.
    now: panel
      ? `${NOW} ${HEADING_ONLY}`
      : `${NOW} *:mx-auto *:w-full *:max-w-[calc((100cqh-8.5rem)*16/9)] [@container_room_(max-height:17rem)]:*:max-w-[max(calc((100cqh-144px)*16/9),min(calc((100cqh-104px)*16/9),200px))]`,
    side: 'contents',
    // Next measures the height left for it, to know whether its picture fits.
    next: panel
      ? `${NEXT} ${HEADING_ONLY}`
      : `${NEXT} min-h-0 overflow-hidden [container-type:size]`,
    nextRow: !panel,
    panels: panel ? PANELS : 'contents',
    notes: NOTES,
  };
}

// Sideways with the notes hidden: Now takes the room, as much of it as its height allows.
function sidewaysNoNotesGrid(panel: boolean): PresenterGridClasses {
  const layout = panel
    ? "grid-cols-[minmax(0,3fr)_minmax(0,2fr)] grid-rows-[auto_minmax(0,1fr)] [grid-template-areas:'now_next'_'now_panel']"
    : "grid-cols-[minmax(0,3fr)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] [grid-template-areas:'now_next']";
  return {
    box: TABLET_BOX,
    grid: `${TABLET_GRID} ${layout}`,
    now: `${NOW} ${NOW_FITS} [@container_room_(max-height:17rem)]:*:max-w-[calc((100cqh-48px)*16/9)]`,
    side: 'contents',
    next: NEXT,
    nextRow: panel,
    panels: panel ? PANELS : 'contents',
    notes: NOTES,
  };
}

// Half open: Now and the notes fill the upper half, Next and a panel the lower one. The gap between the two rows holds
// the fold, however wide it is, and 12 px on each side of it.
function halfOpenGrid(notes: boolean, panel: boolean): PresenterGridClasses {
  const columns = 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)]';
  const rows =
    'grid-rows-[calc(var(--fold-upper)-24px)_minmax(0,1fr)] gap-y-[calc(var(--fold-lower)-var(--fold-upper)+24px)]';
  const areas = notes
    ? panel
      ? "[grid-template-areas:'now_notes'_'next_panel']"
      : "[grid-template-areas:'now_notes'_'next_next']"
    : panel
      ? "[grid-template-areas:'now_now'_'next_panel']"
      : "[grid-template-areas:'now_now'_'next_next']";
  return {
    box: TABLET_BOX,
    grid: `${TABLET_GRID} ${columns} ${rows} ${areas}`,
    now: `${NOW} ${NOW_FITS}`,
    side: 'contents',
    next: `${NEXT} ${NEXT_FITS_HALF_OPEN} overflow-hidden`,
    nextRow: false,
    panels: panel ? PANELS : 'contents',
    notes: NOTES,
  };
}

export function presenterGridClasses(
  tablet: PresenterTablet,
  { notes, panel }: { notes: boolean; panel: boolean },
): PresenterGridClasses {
  switch (tablet) {
    case null:
      return mouseGrid(panel);
    case 'upright':
      return uprightGrid(notes, panel);
    case 'sideways':
      return notes ? sidewaysGrid(panel) : sidewaysNoNotesGrid(panel);
    case 'halfOpen':
      return halfOpenGrid(notes, panel);
  }
}

// Next on a tablet, inside a cell marked data-next="row": a 120 px picture with the words beside it. In a cell less than
// 96 px high the picture goes and the label and the note stay.
export const TABLET_NEXT_CLASSES = {
  // One column no wider than the cell: a heading's words that don't wrap would widen it.
  section:
    'grid-cols-1 group-data-[next=row]/next:grid-cols-[120px_minmax(0,1fr)] group-data-[next=row]/next:grid-rows-[auto_1fr] group-data-[next=row]/next:gap-x-3',
  heading:
    'gap-2 group-data-[next=row]/next:col-start-2 group-data-[next=row]/next:row-start-1 [@container_room_(max-height:17rem)]:*:min-w-0 [@container_room_(max-height:17rem)]:*:truncate',
  picture:
    'group-data-[next=row]/next:col-start-1 group-data-[next=row]/next:row-span-2 group-data-[next=row]/next:row-start-1 group-data-[next=row]/next:self-start group-data-[next=row]/next:[@container(max-height:95px)]:hidden',
  note: 'group-data-[next=row]/next:col-start-2 group-data-[next=row]/next:row-start-2 group-data-[next=row]/next:[@container_room_(max-height:17rem)]:truncate group-data-[next=row]/next:[@container(max-height:2.2rem)]:sr-only',
  // Without the picture the words take the whole row.
  words:
    'group-data-[next=row]/next:[@container(max-height:95px)]:col-start-1 group-data-[next=row]/next:[@container(max-height:95px)]:col-span-2',
};

// Where the typed slide number shows: above the bottom bar, and sideways on the right half, clear of Next. Half open,
// above the top bar too, which is down there.
export function typedSlideClass(tablet: PresenterTablet): string {
  switch (tablet) {
    case null:
    case 'upright':
      return 'fixed inset-x-0 bottom-20';
    case 'sideways':
      return 'fixed right-0 bottom-20 left-1/2';
    case 'halfOpen':
      return 'fixed inset-x-0 bottom-32';
  }
}
