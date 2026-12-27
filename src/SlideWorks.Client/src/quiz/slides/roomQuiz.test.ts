import { describe, expect, it } from 'vitest';
import { pollScreenOf } from '../../slides/PollContext';
import { quizControlView } from '../../test-support/fixtures/quizStates';
import { remoteQuizOf, roomQuizOf } from './roomQuiz';

const screenOf = (sample: Parameters<typeof quizControlView>[0]) =>
  pollScreenOf(quizControlView(sample))!.screen;

describe('pollScreenOf on a quiz', () => {
  it.each(['open', 'closedAnswered'] as const)(
    'drops the counts, the right option and how many got it while %s',
    (sample) => {
      const sent = quizControlView(sample);
      expect(sent.quiz!.correct).toBe(2);
      expect(sent.counts.length).toBeGreaterThan(0);

      const screen = screenOf(sample);

      expect(screen.counts).toBeNull();
      expect(screen.correct).toBeNull();
      expect(screen.answerShown).toBe(false);
      expect(screen.quiz!.correct).toBeNull();
      expect(screen.quiz!.gotRight).toBeNull();
      expect(screen.quiz!.lead).toBeNull();
      expect(screen.answered).toBe(sent.answered);
    },
  );

  it('gives them once the answer is shown, though the poll says the room sees no counts', () => {
    const sent = quizControlView('shownRight');
    expect(sent.roomSeesCounts).toBe(false);

    const screen = screenOf('shownRight');

    expect(screen.counts).toEqual(sent.counts);
    expect(screen.answerShown).toBe(true);
    expect(screen.quiz!.correct).toBe(2);
    expect(screen.quiz!.gotRight).toBe(31);
  });

  it('keeps the arrival stamp the countdown is counted from', () => {
    const sent = quizControlView('ready');
    const screen = pollScreenOf({ ...sent, quiz: { ...sent.quiz!, receivedAt: 12 } })!.screen;
    expect(screen.quiz!.receivedAt).toBe(12);
  });
});

describe('roomQuizOf', () => {
  const winners = quizControlView('winnersRevealingNone').quiz!;
  const [first, second, third] = winners.podium!.rows;
  const at = (revealed: number) => roomQuizOf({ ...winners, revealed }).podium!;

  it('names nobody on the podium before its reveal, third place first', () => {
    expect(at(0).rows).toEqual([null, null, null]);
    expect(at(1).rows).toEqual([null, null, { ...third!, place: null }]);
    expect(at(2).rows).toEqual([null, { ...second!, place: null }, { ...third!, place: null }]);
    expect(at(3).rows).toEqual([first, second, third]);
    const hidden = JSON.stringify(roomQuizOf(winners));
    for (const row of [first, second, third]) expect(hidden).not.toContain(row!.name);
  });

  it('says who shares a place only once that place shows', () => {
    const tied = { ...winners, podium: { ...winners.podium!, tiedMore: 2, sharedFirst: 3 } };
    const shared = (revealed: number) => {
      const { tiedMore, sharedFirst } = roomQuizOf({ ...tied, revealed }).podium!;
      return [tiedMore, sharedFirst];
    };
    expect([0, 1, 3].map(shared)).toEqual([
      [0, 0],
      [2, 0],
      [2, 3],
    ]);
  });

  it('has the wall on the start screen and the board on its step, and neither elsewhere', () => {
    const start = quizControlView('startNamed').quiz!;
    const board = quizControlView('boardUp').quiz!;
    expect(roomQuizOf(start).wall).toEqual(start.wall);
    expect(roomQuizOf(board).board).toEqual(board.board);
    expect(start.wall.length).toBeGreaterThan(0);
    expect(roomQuizOf({ ...board, wall: start.wall }).wall).toEqual([]);
    expect(roomQuizOf({ ...start, board: board.board, podium: winners.podium })).toMatchObject({
      board: null,
      podium: null,
    });
  });
});

describe('remoteQuizOf', () => {
  it('has the podium only as far as it is revealed', () => {
    const winners = quizControlView('winnersRevealingNone').quiz!;
    const [, , third] = winners.podium!.rows;
    expect(remoteQuizOf(winners).podium!.rows).toEqual([null, null, null]);
    expect(remoteQuizOf({ ...winners, revealed: 1 }).podium!.rows).toEqual([
      null,
      null,
      { ...third!, place: null },
    ]);
  });

  it('has the correct option only once it is shown', () => {
    const open = quizControlView('open').quiz!;
    expect(open.correct).toBe(2);
    expect(remoteQuizOf(open)).toMatchObject({ correct: null, gotRight: null });
    expect(remoteQuizOf(quizControlView('shownRight').quiz!)).toMatchObject({
      correct: 2,
      gotRight: 31,
    });
  });
});
