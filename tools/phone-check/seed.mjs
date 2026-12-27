// Fills an empty app with the data the scenes open, through the public MCP tools and the app's own API. Every step that
// fails is kept in `problems` and the rest goes on, so one refused slide doesn't cost the whole run.
import { readFile } from 'node:fs/promises';
import { PEOPLE } from './client.mjs';

const LONG_TITLE =
  'Quarterly platform reliability review for the Northwind Harbour fulfilment and internationalisation teams';
const LONG_LINK =
  'https://example.test/reports/northwind-harbour/fulfilment/2026/quarterly-platform-reliability-review-appendix-b.pdf';
const NOTES = [
  'Start with the incident that everyone remembers, then say what changed since.',
  `The full numbers are in the appendix: ${LONG_LINK}`,
  'Pause here. Ask who has been paged at night this quarter, and wait for hands.',
  'Do not read the slide out. Give one example from the checkout service and move on.',
  'Internationalisationandlocalisationreadinessreviewchecklistforeveryregion is the board name.',
].join('\n\n');

// The live deck's slides in order; the first fixture of each layout in src/contracts/fit-fixtures, its fullest.
export const LIVE_LAYOUTS = [
  'title',
  'join',
  'poll',
  'ranking',
  'scales',
  'points',
  'grid',
  'guess',
  'pin',
  'word-cloud',
  'open-text',
  'qa',
];

const LONG_LAYOUTS = [
  'title',
  'statement',
  'bullets',
  'cards',
  'bars',
  'big-number',
  'compare',
  'flow',
  'gantt',
  'levels',
  'links',
  'practice',
  'rules',
  'table',
  'two-column',
  'close',
];

export async function seed({ app, root }) {
  const problems = [];
  const me = PEOPLE.presenter;
  const step = async (name, run) => {
    try {
      return await run();
    } catch (error) {
      problems.push(`${name}: ${error.message.split('\n')[0]}`);
      return undefined;
    }
  };

  // The presenter signs in first, so the admin seat is theirs; the others exist once they have signed in.
  for (const person of Object.values(PEOPLE)) {
    await step(`sign in ${person.email}`, () => app.api(person, 'GET', '/api/me'));
  }

  const slotsOf = async (layout) => {
    const file = await readFile(`${root}/src/contracts/fit-fixtures/${layout}.json`, 'utf8');
    return Object.values(JSON.parse(file))[0].slots;
  };
  const picture = await readFile(
    `${root}/src/SlideWorks.Client/src/test-support/fixtures/sample-image.png`,
  );

  const uploadPicture = async (deck) => {
    const upload = await app.mcp(me, 'upload_image', {
      deck,
      name: 'floor-plan.png',
      contentType: 'image/png',
    });
    const response = await fetch(upload.uploadUrl, {
      method: 'PUT',
      headers: { 'content-type': 'image/png' },
      body: picture,
    });
    if (!response.ok) throw new Error(`upload: ${response.status}`);
    return upload.image;
  };

  const deckOf = async (person, title, layouts, extra = () => ({})) => {
    const made = await app.api(person, 'POST', '/api/decks', { title: title.slice(0, 120) });
    for (const [index, layout] of layouts.entries()) {
      await step(`${title.slice(0, 20)} slide ${index + 1} ${layout}`, async () => {
        const slots = await slotsOf(layout);
        await fillPictures(slots, () => uploadPicture(made.id));
        await app.mcp(person, 'add_slide', { deck: made.id, layout, slots, ...extra(index) });
      });
    }
    return made.id;
  };

  const live = await deckOf(me, LONG_TITLE, LIVE_LAYOUTS, () => ({ notes: NOTES }));
  const long = await deckOf(me, `Every chart: ${LONG_TITLE}`, LONG_LAYOUTS, (i) => ({
    notes: i % 2 === 0 ? NOTES : undefined,
  }));
  await step('long deck sharing', async () => {
    await app.mcp(me, 'set_sharing', {
      deck: long,
      level: 'named',
      viewers: [PEOPLE.second.email, PEOPLE.fourth.email],
    });
  });
  await step('long deck talk length', () =>
    app.mcp(me, 'set_talk_length', { deck: long, minutes: 45 }),
  );
  await step('long deck parts', () =>
    app.mcp(me, 'set_parts', {
      deck: long,
      parts: ['Where the platform stands today', 'What the fulfilment teams asked for next'],
    }),
  );

  const shared = await deckOf(
    PEOPLE.second,
    'Internationalisationandlocalisationreadinessreviewforeveryregion',
    ['title', 'bullets'],
  );
  await step('share a deck with the presenter', () =>
    app.mcp(PEOPLE.second, 'set_sharing', { deck: shared, person: me.email, access: 'write' }),
  );

  const deleted = await deckOf(me, `Draft: ${LONG_TITLE}`, ['title']);
  await step('delete a deck', () => app.mcp(me, 'delete_deck', { deck: deleted, confirmed: true }));

  const template = await step('template draft', async () => {
    const made = await app.mcp(me, 'create_template', {
      name: 'Northwind Harbour internationalisation house style',
      from: 'talk',
    });
    const id = made.template ?? made.id;
    // The manifest's own sample palette, with every text colour washed out, so publishing has contrast rows to fail.
    const sample = await readFile(`${root}/src/contracts/template-manifest.sample.json`, 'utf8');
    const palette = { ...JSON.parse(sample).palette, ink: '#e8eaee', muted: '#eef0f3' };
    delete palette.extras;
    await app.mcp(me, 'update_template', { template: id, manifest: { palette } });
    return { id };
  });

  // A published template shared by link, for the page a signed-out visitor lands on.
  const published = await step('published template', async () => {
    const made = await app.mcp(me, 'create_template', {
      name: 'Internationalisationandlocalisation style for all regions',
      from: 'workshop',
    });
    await app.mcp(me, 'publish_template', { template: made.template });
    await app.mcp(me, 'set_sharing', { template: made.template, level: 'link' });
    return made.template;
  });

  const page = async (name, shortName, text, visibility) => {
    const made = await app.mcp(me, 'create_page', {
      name,
      shortName,
      purpose:
        'Pulls the numbers for every region and turns them into slides the whole team can read.',
      text,
      visibility,
    });
    return (made.page ?? made).id;
  };
  const prompt = Array.from(
    { length: 40 },
    (_, i) =>
      `## Step ${i + 1}: read the numbers\n\nTake the figures for {region} from ${LONG_LINK} and keep one claim per slide.`,
  ).join('\n\n');
  const publicPage = await step('public page', () =>
    page(
      'Northwind Harbour fulfilment and internationalisation sprint data',
      'northwind-harbour-fulfilment-data',
      prompt,
      'public',
    ),
  );
  const privatePage = await step('private page', () =>
    page(
      'Internationalisationandlocalisationreadinessreviewchecklist',
      'internationalisation-readiness-check',
      prompt,
      'private',
    ),
  );
  await step('a file on the page', async () => {
    const upload = await app.mcp(me, 'upload_page_file', {
      page: privatePage,
      filename: 'export_regional_fulfilment_numbers_for_the_quarterly_review.csv',
    });
    const response = await fetch(upload.upload_url ?? upload.uploadUrl, {
      method: 'PUT',
      body: 'region,orders\nnorth,48200\n',
    });
    if (!response.ok) throw new Error(`upload: ${response.status}`);
    const file = await response.json();
    await app.mcp(me, 'update_page', { page: privatePage, files: [file.id] });
  });

  const playbook = await step('playbook', async () => {
    const made = await app.mcp(me, 'create_playbook', {
      name: 'Quarterly internationalisation and fulfilment readiness review',
      shortName: 'quarterly-internationalisation-review',
      purpose:
        'Builds the quarterly review deck for every regional team, from the numbers to the asks.',
      prompt,
      inputs: [
        {
          name: 'region',
          description: 'Which region the review is for, as the finance system spells it.',
          required: true,
          example: 'Asia Pacific and Oceania fulfilment centres',
        },
        {
          name: 'quarter',
          description: 'The quarter to report.',
          required: false,
          example: 'Q3 2026',
        },
      ],
      parts: ['prompt', privatePage, publicPage].filter(Boolean),
    });
    return made.playbook;
  });
  await step('share the playbook', () =>
    app.api(me, 'PUT', `/api/playbooks/${playbook}/sharing`, {
      level: 'named',
      people: [PEOPLE.second, PEOPLE.third, PEOPLE.fourth].map((p, i) => ({
        email: p.email,
        access: i === 0 ? 'write' : 'read',
      })),
      confirm: true,
    }),
  );

  return {
    problems,
    live,
    long,
    shared,
    deleted,
    template,
    published,
    playbook,
    publicPage,
    privatePage,
  };
}

// Any image slot, however deep, gets a picture of the deck's own: the fixtures name images no deck has.
async function fillPictures(node, upload) {
  for (const [key, value] of Object.entries(node)) {
    if (key === 'image' && typeof value === 'string') node[key] = await upload();
    else if (value && typeof value === 'object') await fillPictures(value, upload);
  }
}
