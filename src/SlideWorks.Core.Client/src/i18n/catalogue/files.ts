// Every catalogue file, imported once, here (C2). The loader (index.ts) builds the resources from these. Nobody edits
// this file after it was written: the extractor rewrites the JSON files' contents, never this list. No import.meta.glob
// and no require.context, so Vite, Playwright CT and Metro all read it the same way.
import common from './source/common.json' with { type: 'json' };
import countdown from './source/countdown.json' with { type: 'json' };
import deckFiles from './source/deck-files.json' with { type: 'json' };
import guestLanguage from './source/guest-language.json' with { type: 'json' };
import guestListen from './source/guest-listen.json' with { type: 'json' };
import guestShell from './source/guest-shell.json' with { type: 'json' };
import nativeListen from './source/native-listen.json' with { type: 'json' };
import nativeShell from './source/native-shell.json' with { type: 'json' };
import polls from './source/polls.json' with { type: 'json' };
import qaAsk from './source/qa-ask.json' with { type: 'json' };
import qaList from './source/qa-list.json' with { type: 'json' };
import qaRow from './source/qa-row.json' with { type: 'json' };
import questions from './source/questions.json' with { type: 'json' };
import quiz from './source/quiz.json' with { type: 'json' };
import screen from './source/screen.json' with { type: 'json' };
import time from './source/time.json' with { type: 'json' };
import wheel from './source/wheel.json' with { type: 'json' };

import de from './de.json' with { type: 'json' };
import es from './es.json' with { type: 'json' };
import fr from './fr.json' with { type: 'json' };
import id from './id.json' with { type: 'json' };
import it from './it.json' with { type: 'json' };
import ja from './ja.json' with { type: 'json' };
import ko from './ko.json' with { type: 'json' };
import ms from './ms.json' with { type: 'json' };
import nl from './nl.json' with { type: 'json' };
import pt from './pt.json' with { type: 'json' };
import th from './th.json' with { type: 'json' };
import vi from './vi.json' with { type: 'json' };
import zhHans from './zh-Hans.json' with { type: 'json' };
import zhHant from './zh-Hant.json' with { type: 'json' };

export const sourceFiles = [
  common,
  countdown,
  deckFiles,
  guestLanguage,
  guestListen,
  guestShell,
  nativeListen,
  nativeShell,
  polls,
  qaAsk,
  qaList,
  qaRow,
  questions,
  quiz,
  screen,
  time,
  wheel,
];

export const languageFiles: Record<string, Record<string, string>> = {
  de,
  es,
  fr,
  id,
  it,
  ja,
  ko,
  ms,
  nl,
  pt,
  th,
  vi,
  'zh-Hans': zhHans,
  'zh-Hant': zhHant,
};
