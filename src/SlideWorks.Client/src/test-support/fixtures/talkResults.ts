// The results page's sample (SW-12 K5), src/contracts/screens/talk-results.json: a deck's talks, one talk with every
// kind of answers, and a page of a round's texts.
import json from '@contracts/screens/talk-results.json' with { type: 'json' };
import type { AnswerPage, TalkList, TalkView } from '../../pages/results/types';
import type { Widen } from './widen';

// An import widens literal unions to strings and pairs to lists; pages/results/types.test.ts checks both.
export const talkList = json.list satisfies Widen<TalkList> as TalkList;
export const talk = json.talk satisfies Widen<TalkView> as unknown as TalkView;
// The last page of the round of texts.
export const answerPage = json.answers satisfies Widen<AnswerPage> as AnswerPage;
// The same answers as a page with a next one.
export const answerPageWithNext: AnswerPage = {
  ...answerPage,
  total: 125,
  next: answerPage.answers[answerPage.answers.length - 1].number,
};
export const emptyTalkList: TalkList = { title: talkList.title, talks: [], withoutAnswers: 0 };
