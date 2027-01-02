import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { FilesAfterStatus } from '../deckFiles/guest/FilesAfter';
import { useFilesAfter } from '../deckFiles/guest/useFilesAfter';
import { useT } from '../i18n/useT';
import type { AudienceStatus } from './useAudience';
import type { AudienceState } from './audienceEvents';
import { GuestEnded } from './GuestEnded';
import type { CaptionSource } from '../captions/captionFeed';
import { GuestFollowing } from './GuestFollowing';
import { GuestJoined } from './GuestJoined';
import { GuestLobby } from './GuestLobby';
import { GuestNeedsCookies } from './GuestNeedsCookies';
import { GuestOffline } from './GuestOffline';
import { GuestShell } from './GuestShell';
import type { GuestView } from './guestView';
import type { GuestLanguageControl } from './language/useGuestLanguage';
import { GUEST_TEST_IDS } from './testIds';
import type { Retry } from './useRetry';
import { ReconnectingBanner } from './ReconnectingBanner';

// How long "You're in" shows after the first live state. A guest still on the page when a second session starts doesn't
// see it again: joinedDone is never reset.
const JOINED_MS = 2000;

// Picks the one screen for the phase and the connection status, and lays the reconnecting banner and the privacy sheet
// over it. The phase comes from the state; this never works it out. Outside the talk it also holds the guest's files
// (SW-569 C11): on the Thanks page, which a guest with files gets in the lobby too. A phone that showed files before the lobby reads the
// list there whether or not the view says hasFiles.
export function GuestScreens({
  view,
  state,
  status,
  onRetry,
  language = null,
  captions,
  setListening,
}: {
  view: GuestView;
  state: AudienceState;
  status: AudienceStatus;
  onRetry: Retry;
  // The language choice, or null (the default) while the deck's translations are off.
  language?: GuestLanguageControl | null;
  // The subtitles source, passed on to the following screen.
  captions?: CaptionSource;
  // Tells the hub whether this phone is listening, passed on to the following screen.
  setListening: (listening: boolean) => Promise<void>;
}) {
  const t = useT();
  const { code = '' } = useParams();
  const [joinedDone, setJoinedDone] = useState(false);
  const [questionWaiting, setQuestionWaiting] = useState(false);
  const [pollPicked, setPollPicked] = useState(false);
  const live = state.phase === 'live';
  const ended = state.phase === 'ended';

  // Once offline, the offline screen stays up through 'connecting' (a successful re-read puts the status back there) until
  // the hub is live again, so its backoff keeps growing and its focus isn't taken every few seconds. A talk that has ended
  // wins over all of it: the thank-you screen is true whatever the network does.
  const [heldOffline, setHeldOffline] = useState(false);
  if (status === 'offline' && !heldOffline) setHeldOffline(true);
  else if ((status === 'live' || status === 'needs_cookies') && heldOffline) setHeldOffline(false);
  const offline = !ended && (status === 'offline' || (heldOffline && status === 'connecting'));
  const needsCookies = !ended && status === 'needs_cookies';
  const following = !offline && !needsCookies && live && joinedDone;

  // A phone that wants a language other than the primary holds its first render for the hub's answer to the join
  // (JoinAudience, then SetLanguage), so a slow SetLanguage never shows the primary slide first. Every other phone,
  // including every phone of a deck with translations off, starts the "You're in" timer as before (SW-883 D29). The latch
  // keeps later reconnects from going back to "You're in".
  const waitsForLanguage =
    language != null &&
    language.wanted != null &&
    language.wanted !== language.translations.primary;
  const [joinAnswered, setJoinAnswered] = useState(false);
  if (status === 'live' && !joinAnswered) setJoinAnswered(true);
  const ready = !waitsForLanguage || joinAnswered;

  useEffect(() => {
    if (!live || !ready) return;
    const timer = setTimeout(() => setJoinedDone(true), JOINED_MS);
    return () => clearTimeout(timer);
  }, [live, ready]);

  // Files added during the talk leave hasFiles unset, and the ended state names none: the phone remembers it had some.
  const [hadFiles, setHadFiles] = useState(false);
  if (!hadFiles && state.files?.length) setHadFiles(true);
  const lobby = state.phase === 'lobby';
  const wantsFiles = (ended || lobby) && (hadFiles || view.hasFiles === true);
  const after = useFilesAfter(code, state.phase, wantsFiles);
  const list = after.result !== 'failed' && after.result?.files.length ? after.result : null;
  const thanks = <GuestEnded view={view} code={code} files={list} />;

  let screen;
  if (ended) screen = thanks;
  else if (needsCookies) screen = <GuestNeedsCookies onRetry={onRetry} />;
  else if (offline) screen = <GuestOffline onRetry={onRetry} />;
  else if (lobby && list) screen = thanks;
  else if (lobby && wantsFiles && after.result === null)
    screen = (
      <main className="flex flex-1 items-center justify-center">
        <p data-testid={GUEST_TEST_IDS.loading}>{t('Loading')}</p>
      </main>
    );
  else if (lobby) screen = <GuestLobby view={view} />;
  else if (!joinedDone) screen = <GuestJoined view={view} />;
  else
    screen = (
      <GuestFollowing
        view={view}
        state={state}
        status={status}
        language={language}
        captions={captions}
        setListening={setListening}
        onQuestionWaiting={setQuestionWaiting}
        onPollPicked={setPollPicked}
      />
    );
  const { activity } = state;
  const onPoll = activity?.type === 'poll' && activity.phase === 'open' && !activity.ask;

  return (
    <GuestShell fill={following} files={view.hasFiles || hadFiles}>
      {screen}
      {wantsFiles && (ended || (!offline && !needsCookies)) && (
        <FilesAfterStatus
          failed={after.result === 'failed'}
          retrying={after.retrying}
          onRetry={after.retry}
        />
      )}
      {status === 'reconnecting' && !ended && (
        <ReconnectingBanner
          safe={
            following && questionWaiting
              ? 'question'
              : following && onPoll && pollPicked
                ? 'pick'
                : null
          }
        />
      )}
    </GuestShell>
  );
}
