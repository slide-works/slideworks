import { useState, type ReactNode } from 'react';
import { useSeatedFiles } from '../../deckFiles/guest/useSeatedFiles';
import { useAppLanguage } from '../../i18n/AppLanguage';
import type { AudienceState } from '../../guest/audienceEvents';
import type { AudienceStatus } from '../../guest/useAudience';
import { GuestTabs, type GuestTab } from './GuestTabs';
import { QuestionsLive } from './QuestionsLive';
import { ReactionsLive } from './ReactionsLive';

export type GuestQaProps = {
  code: string;
  state: AudienceState;
  status: AudienceStatus;
  presenter: string;
  // SW-5's following page under the header: the Slide tab.
  children: ReactNode;
};

// The guest page's Q&A, reactions and files (Q8, SW-569 C10): holds the tab showing, gives the parts the phone's questions
// and reactions, and lays the tabs over SW-5's following page. GuestFollowing renders it around the slide, progress and activity.
export function GuestQa({ code, state, status, presenter, children }: GuestQaProps) {
  const [tab, setTab] = useState<GuestTab>('slide');
  const { language } = useAppLanguage();
  const room = state.room;
  const on = room !== null && room.questions !== 'off';
  const files = useSeatedFiles(state.files, status);
  // The tab the guest was on went away (questions turned off, the last file taken back): back to the slide, so that its
  // return lands there too.
  const gone = (tab === 'questions' && !on) || (tab === 'files' && !files?.length);
  if (gone) setTab('slide');
  const shown = gone ? 'slide' : tab;
  return (
    <QuestionsLive
      code={code}
      language={language}
      room={room}
      status={status}
      showing={shown === 'questions'}
    >
      <ReactionsLive code={code} room={room} status={status}>
        <GuestTabs
          tab={shown}
          onTab={setTab}
          activity={state.activity}
          room={room}
          code={code}
          files={files}
          presenter={presenter}
        >
          {children}
        </GuestTabs>
      </ReactionsLive>
    </QuestionsLive>
  );
}
