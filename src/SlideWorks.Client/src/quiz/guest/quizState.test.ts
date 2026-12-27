import { describe, expect, it } from 'vitest';
import { quizAnswer, quizGuestView } from '../../test-support/fixtures/quizStates';
import type { QuizSample } from '../../test-support/fixtures/quizStates';
import { quizStateOf, type QuizStateInput, type QuizTap, type QuizTapSend } from './quizState';

const { request } = quizAnswer();
const tap = (send: QuizTapSend): QuizTap => ({
  round: request.round,
  pick: request.picks[0]!,
  send,
  elapsedMs: send === 'sent' ? 3000 : null,
});

function of(sample: QuizSample, over: Partial<QuizStateInput> = {}) {
  const view = quizGuestView(sample);
  return quizStateOf({
    quiz: view.activity!.quiz!,
    guest: view.quiz!,
    tap: null,
    online: true,
    ...over,
  });
}

describe('quizStateOf, one row of C11 at a time', () => {
  it('start, no name: the name box', () => {
    expect(of('startNoName')).toEqual({ row: 'naming', notice: null });
  });
  it('start, named', () => {
    expect(of('startNamed')).toEqual({ row: 'named', notice: null });
  });
  it('start, before the first read', () => {
    expect(of('startNamed', { guest: null }).row).toBe('loading');
  });
  it('waiting', () => {
    expect(of('waiting').row).toBe('waiting');
  });
  it('ready', () => {
    expect(of('ready').row).toBe('ready');
  });
  it('open, no answer', () => {
    expect(of('open').row).toBe('open');
  });
  it('open, sending', () => {
    expect(of('open', { tap: tap('sending') }).row).toBe('sending');
  });
  it('open, sent, also while the connection is away', () => {
    expect(of('openSent', { tap: tap('sent') }).row).toBe('sent');
    expect(of('openSent', { tap: tap('sent'), online: false }).row).toBe('sent');
  });
  it('open, offline, with a tap waiting or none', () => {
    expect(of('open', { tap: tap('offline') }).row).toBe('offline');
    expect(of('open', { online: false }).row).toBe('offline');
  });
  it('open, refused or failed', () => {
    expect(of('open', { tap: tap('failed') }).row).toBe('failed');
  });
  it('closed, answered', () => {
    expect(of('closedAnswered', { tap: tap('sent') }).row).toBe('closedAnswered');
  });
  it('closed, not answered, also after a tap that did not send', () => {
    expect(of('closedNotAnswered').row).toBe('closedNotAnswered');
    expect(of('closedNotAnswered', { tap: tap('failed') }).row).toBe('closedNotAnswered');
  });
  it('closed, before the phone knows whether an answer counts', () => {
    expect(of('closedNotAnswered', { guest: null }).row).toBe('unknown');
    expect(of('closedNotAnswered', { guest: null, tap: tap('failed') }).row).toBe('unknown');
    const unsure = { ...tap('failed'), unsure: true };
    expect(of('closedNotAnswered', { tap: unsure }).row).toBe('unknown');
  });
  it('closed, late', () => {
    expect(of('closedNotAnswered', { tap: tap('late') }).row).toBe('late');
  });
  it('closed with a tap still on its way', () => {
    expect(of('closedNotAnswered', { tap: tap('offline') }).row).toBe('offline');
    expect(of('closedNotAnswered', { tap: tap('sending') }).row).toBe('sending');
  });
  it('shown', () => {
    expect(of('shownRight', { tap: tap('sent') }).row).toBe('shown');
    expect(of('shownNoAnswer').row).toBe('shown');
  });
  it('board', () => {
    expect(of('boardUp').row).toBe('board');
  });
  it('winners, revealing', () => {
    expect(of('winnersRevealingNone').row).toBe('revealing');
    expect(of('winnersRevealingSecond').row).toBe('revealing');
  });
  it('winners, done', () => {
    expect(of('winnersDone').row).toBe('final');
  });

  it('a renamed or assigned notice takes the whole card where there is no question', () => {
    expect(of('startRenamed').notice).toEqual({ kind: 'renamed', whole: true });
    expect(of('waitingAssigned').notice).toEqual({ kind: 'assigned', whole: true });
    const renamed = { ...quizGuestView('boardUp').quiz!, renamed: true };
    expect(of('boardUp', { guest: renamed }).notice).toEqual({ kind: 'renamed', whole: true });
  });
  it('leaves the place in view under an assigned name', () => {
    expect(of('boardAssigned').notice).toEqual({ kind: 'assigned', whole: false });
    const assigned = { ...quizGuestView('winnersDone').quiz!, assigned: true };
    expect(of('winnersDone', { guest: assigned }).notice).toEqual({
      kind: 'assigned',
      whole: false,
    });
  });
  it('is one line above a question that is ready, open, closed or shown', () => {
    expect(of('openRenamed').notice).toEqual({ kind: 'renamed', whole: false });
    expect(of('openAssignedLate').notice).toEqual({ kind: 'assigned', whole: false });
    for (const sample of ['ready', 'closedAnswered', 'shownRight'] as const) {
      const guest = { ...quizGuestView(sample).quiz!, assigned: true };
      expect(of(sample, { guest }).notice).toEqual({ kind: 'assigned', whole: false });
    }
  });
});
