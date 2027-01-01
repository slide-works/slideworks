import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import type { PollControlSend } from '../polls/presenter/usePollControl';
import type { PollControlView } from '../polls/types';
import type { LayoutName } from '../slides/slots';
import { pollControlView } from '../test-support/fixtures/pollStates';
import {
  quickPollControl,
  quickPollControlState,
  quickPollItem,
} from '../test-support/fixtures/quickPollStates';
import { quickOpenAnswer, quickOpenControl } from '../test-support/fixtures/quickOpenStates';
import type { OpenResponseQuickSide } from '../openResponses/presenter/useOpenResponseControl';
import * as api from './api';
import { QUICK_POLL_FAILED, QUICK_POLL_REFUSAL_MESSAGES } from './messages';
import {
  ASK_OFF,
  holdPollView,
  useQuickOpenSource,
  useQuickPollSource,
  type QuickPollValue,
} from './useQuickPoll';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('./api');
let live = true;
vi.mock('../live/LiveSessionProvider', () => ({
  useLiveSessionContext: () => ({ liveView: live ? {} : null, live }),
}));

const held = (...views: PollControlView[]) => new Map(views.map((view) => [view.slide, view]));

describe('holdPollView', () => {
  const shown = quickPollControl('yesNo', 'open', { slide: 8, seq: 10 });
  const gone = { ...quickPollControlState('dismissed'), slide: 8 };

  it('removes a dismissed poll whatever its seq, and takes no later view of it', () => {
    const dismissed = new Set<string>();
    const after = holdPollView(held(shown), { ...gone, seq: 5 }, dismissed);
    expect(after.get(8)).toBeNull();

    expect(holdPollView(after, shown, dismissed).get(8)).toBeNull();
    expect(holdPollView(after, { ...shown, seq: 99 }, dismissed).get(8)).toBeNull();
  });

  it('removes it from the slide it is held under, not the one the dismissal names', () => {
    const after = holdPollView(held(shown), { ...gone, slide: 9, seq: 11 }, new Set());
    expect(after.get(8)).toBeNull();
  });

  it("leaves the slide's own poll in place on a late dismissal", () => {
    const own = pollControlView('open', { slide: 8, seq: 3 });
    expect(holdPollView(held(own), { ...gone, seq: 99 }, new Set()).get(8)).toBe(own);
  });

  it('drops a view no newer than the one held for its slide', () => {
    const views = held(shown);
    expect(holdPollView(views, { ...shown, seq: 10 }, new Set())).toBe(views);
  });
});

let root: Root;
let value: QuickPollValue;
const sent: { slide: number; view: PollControlView }[] = [];
const reread = vi.fn();
const saved = vi.fn();
const report = (next: QuickPollValue) => {
  value = next;
};

const send: PollControlSend = async (slide, call, failed) => {
  try {
    sent.push({ slide, view: await call() });
    return true;
  } catch (failure) {
    failed(failure);
    return false;
  }
};

type Props = {
  slide?: number;
  layout?: LayoutName;
  control?: PollControlView | null;
  readError?: string | null;
};

function Reader({ slide = 8, layout, control = null, readError = null }: Props) {
  const source = useQuickPollSource({
    deckId: 'deck-1',
    slide,
    layout,
    control,
    readError,
    send,
    reread,
    saved,
  });
  useEffect(() => report(source.value));
  return null;
}

const render = (props: Props = {}) => act(async () => root.render(createElement(Reader, props)));

beforeEach(() => {
  live = true;
  sent.length = 0;
  vi.resetAllMocks();
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(async () => root.unmount());
});

describe('useQuickPoll', () => {
  const open = quickPollControl('yesNo', 'open', { slide: 8 });
  const id = open.quick!.id;

  it('gives the quick poll on the slide, and no dismissed one', async () => {
    await render({ control: open });
    expect(value.control).toBe(open);

    await render({ control: quickPollControlState('dismissed') });
    expect(value.control).toBeNull();
    await render({ control: pollControlView('open') });
    expect(value.control).toBeNull();
  });

  it('says why Ask the room is off', async () => {
    await render({ layout: 'bullets' });
    expect(value.off).toBeNull();
    await render({ layout: 'poll' });
    expect(value.off).toBe(ASK_OFF.ownQuestion);
    await render({ layout: 'word-cloud' });
    expect(value.off).toBe(ASK_OFF.ownQuestion);
    await render({ layout: 'bullets', control: open });
    expect(value.off).toBe(ASK_OFF.showing);
    live = false;
    await render({ layout: 'bullets' });
    expect(value.off).toBe(ASK_OFF.notLive);
  });

  it('sends one call at a time, for the slide it was pressed on', async () => {
    let answer!: (view: { poll: PollControlView }) => void;
    vi.mocked(api.startQuickPoll).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await render();

    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    await act(async () => {
      first = value.start({ preset: 'yesNo' });
      second = value.start({ preset: 'agree' });
    });
    expect(await second).toBe(false);
    expect(value.busy).toBe(true);
    expect(api.startQuickPoll).toHaveBeenCalledTimes(1);
    expect(api.startQuickPoll).toHaveBeenCalledWith('deck-1', { preset: 'yesNo', slide: 8 });

    // The presenter moves on before the answer: it still names the slide it was asked on.
    await render({ slide: 9 });
    await act(async () => answer({ poll: open }));
    expect(await first).toBe(true);
    expect(sent).toEqual([{ slide: 8, view: expect.objectContaining({ slide: 8 }) }]);
    expect(value.busy).toBe(false);
  });

  it('sends each action its own route for the quick poll on the slide', async () => {
    const answers = { poll: open };
    for (const call of [
      api.closeQuickPoll,
      api.revealQuickPoll,
      api.dismissQuickPoll,
      api.startQuickPollRound,
      api.sizeQuickPoll,
    ])
      vi.mocked(call).mockResolvedValue(answers);
    await render({ control: open });

    await act(async () => void (await value.close()));
    await act(async () => void (await value.reveal()));
    await act(async () => void (await value.back()));
    await act(async () => void (await value.round()));
    await act(async () => void (await value.size(true)));

    for (const call of [
      api.closeQuickPoll,
      api.revealQuickPoll,
      api.dismissQuickPoll,
      api.startQuickPollRound,
    ])
      expect(call).toHaveBeenCalledWith('deck-1', id);
    expect(api.sizeQuickPoll).toHaveBeenCalledWith('deck-1', id, true);
    expect(sent).toHaveLength(5);
  });

  it('does nothing without a quick poll', async () => {
    await render();
    expect(await value.close()).toBe(false);
    expect(await value.save()).toBeNull();
    expect(api.closeQuickPoll).not.toHaveBeenCalled();
    expect(api.saveQuickPoll).not.toHaveBeenCalled();
  });

  it('words a refusal, and forgets it on the next call and the next slide', async () => {
    vi.mocked(api.closeQuickPoll).mockRejectedValueOnce(new ApiError('wrong_phase', 409));
    await render({ control: open });
    await act(async () => void (await value.close()));
    expect(value.error).toBe('That changed on another screen.');

    vi.mocked(api.closeQuickPoll).mockResolvedValueOnce({ poll: open });
    await act(async () => void (await value.close()));
    expect(value.error).toBeNull();

    vi.mocked(api.closeQuickPoll).mockRejectedValueOnce(new Error('offline'));
    await act(async () => void (await value.close()));
    expect(value.error).toBe(QUICK_POLL_FAILED);
    await render({ slide: 9 });
    expect(value.error).toBeNull();
  });

  it('keeps a slide_moved refusal across the move it was heard before, and no further', async () => {
    vi.mocked(api.startQuickPoll).mockRejectedValueOnce(new ApiError('slide_moved', 409));
    await render();
    await act(async () => void (await value.start({ preset: 'yesNo' })));

    await render({ slide: 9 });
    expect(value.error).toBe(QUICK_POLL_REFUSAL_MESSAGES.slide_moved);
    await render({ slide: 10 });
    expect(value.error).toBeNull();
  });

  it('forgets a slide_moved refusal heard after the move at the next one', async () => {
    let refuse!: (failure: Error) => void;
    vi.mocked(api.startQuickPoll).mockReturnValueOnce(new Promise((_, no) => (refuse = no)));
    await render();
    let started!: Promise<boolean>;
    await act(async () => void (started = value.start({ preset: 'yesNo' })));
    await render({ slide: 9 });
    await act(async () => {
      refuse(new ApiError('slide_moved', 409));
      await started;
    });
    expect(value.error).toBe(QUICK_POLL_REFUSAL_MESSAGES.slide_moved);

    await render({ slide: 10 });
    expect(value.error).toBeNull();
  });

  it('forgets a refusal when an Ask the room menu or sheet clears it', async () => {
    await render();
    vi.mocked(api.startQuickPoll).mockRejectedValue(new ApiError('not_live', 409));
    await act(async () => void (await value.start({ preset: 'yesNo' })));
    expect(value.error).not.toBeNull();

    await act(async () => value.clearError());

    expect(value.error).toBeNull();
  });

  it('shows a read failure only while there is a quick poll', async () => {
    await render({ control: open, readError: 'Live updates are not arriving.' });
    expect(value.error).toBe('Live updates are not arriving.');
    await render({ readError: 'Live updates are not arriving.' });
    expect(value.error).toBeNull();
  });

  it('gives Save the item and hands it on; a failed one reads the slide again', async () => {
    const item = quickPollItem('waiting');
    vi.mocked(api.saveQuickPoll).mockResolvedValueOnce(item);
    await render({ control: quickPollControl('yesNo', 'closed', { slide: 8 }) });
    await act(async () => expect(await value.save('Which day?')).toBe(item));
    expect(api.saveQuickPoll).toHaveBeenCalledWith('deck-1', id, 'Which day?');
    expect(saved).toHaveBeenCalledWith(item);

    vi.mocked(api.saveQuickPoll).mockRejectedValueOnce(new ApiError('no_answers', 409));
    await act(async () => expect(await value.save()).toBeNull());
    expect(value.error).toBe('Nobody answered this poll.');
    expect(reread).toHaveBeenCalledWith(8);
  });
});

describe('useQuickPoll with a quick word cloud or short text', () => {
  const side = {
    control: null as OpenResponseQuickSide['control'],
    error: null,
    arrive: vi.fn(),
    reread: vi.fn(),
    entry: vi.fn(),
    saved: vi.fn(),
  };

  function Both() {
    const outer = useQuickPollSource({
      deckId: 'deck-1',
      slide: 8,
      layout: 'bullets',
      control: null,
      readError: null,
      send,
      reread,
      saved,
    });
    const source = useQuickOpenSource(outer, side);
    useEffect(() => report(source!.value));
    return null;
  }
  const renderBoth = () => act(async () => root.render(createElement(Both)));

  const open = quickOpenControl('cloud') as NonNullable<OpenResponseQuickSide['control']>;

  beforeEach(() => {
    side.control = open;
  });

  it('is the current one, and nothing else can be asked', async () => {
    await renderBoth();
    expect(value.open).toBe(open);
    expect(value.control).toBeNull();
    expect(value.off).toBe(ASK_OFF.showing);
    expect(await value.reveal()).toBe(false);
    expect(api.revealQuickPoll).not.toHaveBeenCalled();
  });

  it('sends the same actions for it, and takes the answers in', async () => {
    const answer = quickOpenAnswer('cloud', 'closed');
    for (const call of [
      api.closeQuickPoll,
      api.dismissQuickPoll,
      api.startQuickPollRound,
      api.sizeQuickPoll,
    ])
      vi.mocked(call).mockResolvedValue(answer);
    await renderBoth();

    await act(async () => void (await value.close()));
    await act(async () => void (await value.back()));
    await act(async () => void (await value.round()));
    await act(async () => void (await value.size(true)));

    const id = open.quick.id;
    for (const call of [api.closeQuickPoll, api.dismissQuickPoll, api.startQuickPollRound])
      expect(call).toHaveBeenCalledWith('deck-1', id);
    expect(api.sizeQuickPoll).toHaveBeenCalledWith('deck-1', id, true);
    expect(side.arrive).toHaveBeenCalledTimes(4);
    expect(side.arrive).toHaveBeenLastCalledWith(8, expect.objectContaining({ phase: 'closed' }));
    expect(sent).toHaveLength(0);
  });

  it('hides and restores an entry for the round it shows, then reads the slide again', async () => {
    // An answer built before a change of size would put the old size back, so it is not taken in.
    side.entry.mockResolvedValue(quickOpenControl('cloud', 'hidden'));
    await renderBoth();

    await act(async () => void (await Promise.all([value.hide(2), value.restore(3)])));

    expect(side.entry.mock.calls).toEqual([
      [8, 2, 'hide', open.round, 'Excited'],
      [8, 3, 'restore', open.round, 'Unsure'],
    ]);
    expect(side.reread.mock.calls).toEqual([[8], [8]]);
    expect(side.arrive).not.toHaveBeenCalled();
  });

  it.each(['cloud', 'yesNo'] as const)(
    'reads both routes after a refused start of %s',
    async (preset) => {
      side.control = null;
      vi.mocked(api.startQuickPoll).mockRejectedValueOnce(new ApiError('quick_poll_open', 409));
      await renderBoth();

      await act(async () => expect(await value.start({ preset })).toBe(false));

      expect(side.reread).toHaveBeenCalledWith(8);
      // The poll's: `send` reads it after a failed action, and this file's fake does not.
      if (preset === 'cloud') expect(reread).toHaveBeenCalledWith(8);
    },
  );

  it('says why a hide failed, and reads the slide again', async () => {
    side.entry.mockRejectedValue(new ApiError('wrong_phase', 409));
    await renderBoth();

    await act(async () => expect(await value.hide(2)).toBe(false));

    expect(value.error).toBe(QUICK_POLL_REFUSAL_MESSAGES.wrong_phase);
    expect(side.reread).toHaveBeenCalledWith(8);
  });

  it('starts one through the open side', async () => {
    side.control = null;
    vi.mocked(api.startQuickPoll).mockResolvedValue(quickOpenAnswer('text'));
    await renderBoth();

    await act(async () => expect(await value.start({ preset: 'text' })).toBe(true));

    expect(api.startQuickPoll).toHaveBeenCalledWith('deck-1', { preset: 'text', slide: 8 });
    expect(side.arrive).toHaveBeenCalledWith(8, expect.objectContaining({ kind: 'open-text' }));
    expect(sent).toHaveLength(0);
  });
});
