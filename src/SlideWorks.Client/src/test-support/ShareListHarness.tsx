import { useRef, useState } from 'react';
import type { DirectoryView, SharingPerson, SharingTeamView } from '../api/types';
import {
  ShareList,
  type ShareListProps,
  type ShareListValue,
} from '../components/sharing/ShareList';
import { shareListRequest } from '../components/sharing/shareListRequest';
import { itemSharing } from './fixtures/screens';

export type ShareListHarnessProps = {
  noun?: ShareListProps['noun'];
  people?: SharingPerson[];
  teams?: SharingTeamView[];
  directory?: DirectoryView | null;
  paused?: boolean;
  error?: string | null;
};

// Component tests only: ShareList holding its own value, as a dialog does, with the request a Save would send
// shown under it ("null" while what is typed isn't a full email). Starts from the item-sharing sample.
export function ShareListHarness({
  noun = 'playbook',
  people = itemSharing.people,
  teams = itemSharing.teams,
  directory = itemSharing.directory,
  paused = false,
  error = null,
}: ShareListHarnessProps) {
  const [value, setValue] = useState<ShareListValue>(() => ({
    people: people.map((person) => ({ ...person, isNew: false })),
    teams: teams.map((team) => ({ ...team, isNew: false })),
    typed: '',
  }));
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <ShareList
        noun={noun}
        owner={itemSharing.owner}
        directory={directory}
        paused={paused}
        value={value}
        onChange={setValue}
        error={error}
        inputRef={inputRef}
      />
      <output data-testid="share-list-request">
        {JSON.stringify(shareListRequest(value, itemSharing.owner.email))}
      </output>
    </>
  );
}
