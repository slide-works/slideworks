import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { questionActivity } from '../../test-support/fixtures/questionStates';
import type { QuestionAnswerView } from './questionAnswerSession';
import { QuestionCard } from './QuestionCard';

const fake = vi.hoisted(() => ({ body: vi.fn() }));

vi.mock('./inputs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./inputs')>()),
  questionInput: () => ({
    Body: (props: unknown) => {
      fake.body(props);
      return null;
    },
    progress: () => '',
  }),
}));

const values = [4, 3, 5, 3];

// The `sent` the input is drawn with, for a draft that is the answer the server holds.
function sentFor(locked: boolean) {
  const view: QuestionAnswerView = {
    state: locked ? 'sent' : 'choosing',
    draft: values,
    ready: true,
    locked,
    question: 0,
    activity: questionActivity('scales'),
    mine: { picks: [], values, revision: 1 },
    tally: null,
    guess: null,
    elsewhere: false,
    failure: null,
    readRefusal: null,
  };
  const nothing = () => undefined;
  renderToStaticMarkup(
    createElement(QuestionCard, {
      view,
      status: 'live',
      presenter: 'Sam Rivera',
      onChange: nothing,
      onSend: nothing,
      onClear: nothing,
      onEdit: nothing,
    }),
  );
  return (fake.body.mock.lastCall![0] as { sent: boolean }).sent;
}

describe('what the input is told has been sent', () => {
  beforeEach(() => fake.body.mockClear());

  it('says the draft is sent while it shows what was sent', () => {
    expect(sentFor(true)).toBe(true);
  });

  it('doesn’t while the guest is changing the answer', () => {
    expect(sentFor(false)).toBe(false);
  });
});
