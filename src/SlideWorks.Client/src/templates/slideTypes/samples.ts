import sampleDeckJson from '@contracts/sample-deck.json' with { type: 'json' };
import type { DeckPlayView } from '../../api/types';
import type { RenderableSlide } from '../../slides/SlideRenderer';
import type { ImageRef, LayoutName, Slots } from '../../slides/slots';

export const sampleDeck = sampleDeckJson as DeckPlayView;

const picture: ImageRef = { image: 'sample', alt: 'Hills under an evening sun' };

// The first slide of the sample deck in a layout.
function fromDeck<L extends LayoutName>(layout: L): Slots[L] {
  const slide = sampleDeck.slides.find((candidate) => candidate.layout === layout);
  if (!slide) throw new Error(`No ${layout} slide in sample-deck.json`);
  return slide.slots as unknown as Slots[L];
}

// One sample slide per built-in layout: the sample deck's where it has one, else written here.
// The type makes a new layout without a sample a build error.
export const SLIDE_SAMPLES: { [L in LayoutName]: Slots[L] } = {
  // No stamp of its own, so it is stamped only when the template's draft stamp setting says so.
  title: { ...fromDeck('title'), stamp: undefined },
  divider: fromDeck('divider'),
  bullets: fromDeck('bullets'),
  'two-column': {
    ...fromDeck('two-column'),
    right: { image: picture },
  },
  practice: fromDeck('practice'),
  compare: fromDeck('compare'),
  'big-number': fromDeck('big-number'),
  quote: fromDeck('quote'),
  image: {
    kicker: 'Slice it',
    headline: 'The thinnest slice still crosses every step',
    image: picture,
    points: ['One row is one release', 'The first row ships this week'],
    position: 'right',
    caption: 'Width first, then depth',
  },
  video: {
    kicker: 'The demo',
    headline: 'The change is easier to see than to describe',
    url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    caption: 'A two minute walkthrough of the slice',
  },
  table: fromDeck('table'),
  chart: fromDeck('chart'),
  gantt: fromDeck('gantt'),
  'numbered-cards': fromDeck('numbered-cards'),
  rules: fromDeck('rules'),
  cards: fromDeck('cards'),
  statement: {
    kicker: 'The point',
    statement: 'Small batches are how we find out sooner.',
    sub: 'Ship half of it by Friday, then learn from the rest.',
    emphasis: [{ text: 'find out sooner', tone: 'accent' }],
  },
  links: {
    kicker: 'Further reading',
    headline: 'Where to go after this talk',
    links: [
      {
        kind: 'Talk',
        title: 'Small batches, big wins',
        source: 'Conference keynote',
        url: 'https://example.com/talks/small-batches',
      },
      {
        kind: 'Article',
        title: 'The cost of a big batch',
        source: 'Engineering notes',
        url: 'https://example.com/articles/big-batch',
      },
    ],
    qr: { url: 'https://example.com/small-batches', caption: 'example.com/small-batches' },
  },
  stack: {
    kicker: 'Where time goes',
    headline: 'Most of the wait happens after the work is done',
    segments: [
      { label: 'Waiting for release', value: 6, tone: 'negative' },
      { label: 'Waiting for review', value: 3 },
      { label: 'Building', value: 2, tone: 'positive' },
    ],
    unit: 'days',
    total: '11 days end to end',
    points: ['Building is the smallest part', { lead: '55%', text: 'is waiting for a release.' }],
  },
  bars: {
    kicker: 'Lead time',
    headline: 'Smaller changes reach customers sooner',
    bars: [
      { label: 'Large', value: 21, note: 'Three weeks', tone: 'negative' },
      { label: 'Medium', value: 9, note: 'Under two weeks' },
      { label: 'Small', value: 2, note: 'Two days', tone: 'positive' },
    ],
    unit: 'days',
  },
  flow: {
    kicker: 'The path',
    headline: 'Every change takes the same short road',
    nodes: [
      { label: 'Step one', title: 'Slice', text: 'Cut it until it fits in a day.', tone: 'accent' },
      { label: 'Step two', title: 'Review', text: 'One reviewer, the same morning.' },
      { label: 'Step three', title: 'Release', text: 'Behind a flag, then on.', tone: 'positive' },
    ],
    caption: 'Nothing moves on until the step before it is done',
  },
  levels: {
    kicker: 'Where we are',
    headline: 'Each rung makes the next release cheaper',
    levels: {
      title: 'Delivery',
      items: [
        { text: 'Continuous flow', mark: '4' },
        { text: 'Daily releases', mark: '3' },
        { text: 'Weekly releases', mark: '2', state: 'current' },
        { text: 'Quarterly releases', mark: '1' },
      ],
    },
    main: {
      title: 'This quarter',
      icon: 'rocket',
      items: ['We ship every week', { lead: 'Next:', text: 'ship daily behind flags.' }],
    },
  },
  'columns-list': {
    kicker: 'Take home',
    headline: 'Three things to try on Monday',
    columns: [
      { title: 'See', items: ['Watch one customer', 'Note where they stop'] },
      { title: 'Ship', items: ['Change one thing', 'Release it the same day'] },
      { title: 'Learn', items: ['Ask what is next', 'Share what you heard'] },
    ],
  },
  timeline: {
    kicker: 'The week',
    headline: 'Monday to Friday, one change at a time',
    events: [
      { when: 'Monday', text: 'Pick the smallest change a customer can see.' },
      { when: 'Wednesday', text: 'Release it behind a flag.' },
      { when: 'Friday', text: 'Show what shipped and ask what is next.' },
    ],
  },
  loop: {
    kicker: 'The cycle',
    headline: 'See it, ship it, learn, then go again',
    steps: [
      { label: 'See', text: 'Watch one customer use it.' },
      { label: 'Ship', text: 'Change one thing they felt.' },
      { label: 'Learn', text: 'Ask what they do next.' },
    ],
  },
  close: fromDeck('close'),
  join: {},
  poll: {
    question: 'How often does your team release?',
    options: ['Every day', 'Every week', 'Every month', 'Less often'],
  },
  qa: {},
  'word-cloud': { question: 'One word for how releases feel today?' },
  'open-text': { question: 'What would help you ship smaller changes?' },
  scales: {
    question: 'How true is this for your team?',
    statements: ['We ship small changes', 'Reviews start quickly', 'Rolling back is easy'],
    minLabel: 'Not yet',
    maxLabel: 'Always',
  },
  ranking: {
    question: 'What slows releases down most?',
    items: ['Waiting for review', 'Manual testing', 'Release meetings', 'Large changes'],
  },
  points: {
    question: 'Where should we spend the next month?',
    options: ['Faster builds', 'Feature flags', 'Better tests', 'Smaller stories'],
  },
  grid: {
    question: 'Which changes should we try first?',
    items: ['Feature flags', 'Daily releases', 'Pair reviews'],
    x: ['Hard to do', 'Easy to do'],
    y: ['Low value', 'High value'],
  },
  guess: { question: 'How many releases did we make last year?', lowest: 0, highest: 500 },
  pin: { question: 'Where does your work wait the longest?', image: picture },
  quiz: {
    title: 'How well do you know our releases?',
    questions: [
      {
        question: 'Which change is quickest to review?',
        options: ['A small one', 'A large one', 'One with no tests'],
      },
      { question: 'A flag lets a change ship before its launch.', kind: 'true-false' },
    ],
  },
  timer: {
    headline: 'Group work',
    instruction: 'Pairs. One keyboard. Score your partner’s guardrail.',
  },
  wheel: {
    headline: 'Who shares their check first?',
    entries: ['Sam Rivera', 'Alex Chen', 'Mira Okafor'],
  },
  code: {
    kicker: 'Ship it',
    headline: 'A flag lets the change ship before the launch',
    code: {
      text: 'export function checkout(cart: Cart, flags: Flags) {\n  if (flags.newTotals) {\n    return totalsFor(cart);\n  }\n  return legacyTotals(cart);\n}',
      language: 'typescript',
      file: 'checkout.ts',
    },
    focus: [{ from: 2, to: 4 }],
  },
};

// The sample slides of the built-in layouts named, numbered in that order.
export function sampleSlides(layouts: readonly LayoutName[]): RenderableSlide[] {
  return layouts.map(
    (layout, index) =>
      ({
        number: index + 1,
        layout,
        part: 1,
        deepDive: false,
        slots: SLIDE_SAMPLES[layout],
      }) as RenderableSlide,
  );
}
