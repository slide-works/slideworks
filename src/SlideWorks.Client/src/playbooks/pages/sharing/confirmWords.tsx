import type { ItemSharingResult, ItemVisibility } from '../../../api/types';
import { joinNames } from '../files/fileWords';
import type { PageFileView, PageUsedIn } from '../types';

export type ConfirmInput = {
  name: string;
  server: string;
  target: ItemVisibility;
  // The server's answer to the change without `confirm`.
  answer: ItemSharingResult;
  usedIn: PageUsedIn;
  files: PageFileView[];
  // Whether someone on the list being saved has Can edit.
  othersEdit: boolean;
};

// Making a page public hands its files to everyone who can see it.
function filesNote(files: PageFileView[]) {
  if (files.length === 0) return null;
  const one = files.length === 1;
  return (
    <p className="text-meta text-ink">
      <b>
        It brings {files.length} {one ? 'file' : 'files'}:
      </b>{' '}
      {joinNames(files.map((file) => file.name))}. Other people can download {one ? 'it' : 'them'},
      and their agents may run {one ? 'it' : 'them'}. Check {one ? 'it' : 'them'} for passwords and
      keys first.
    </p>
  );
}

// What the confirmation says. Going public always has something to say (it names the server); leaving Public only when other
// people lose the page or the owner's public playbooks go private with it, and `lines` is empty otherwise.
export function confirmWords(input: ConfirmInput) {
  const { name, server, target, answer, usedIn, files, othersEdit } = input;
  if (target === 'public') {
    const read = `Everyone signed in to ${server} can read it, use it in their playbooks and copy it.`;
    return {
      title: `Make "${name}" public?`,
      lines: [
        othersEdit ? read : `${read} Only you can edit it.`,
        'Your later edits reach their playbooks on the next run.',
      ],
      note: filesNote(files),
      confirmLabel: 'Make public',
    };
  }
  const used = usedIn.yours.length + usedIn.others;
  const lines: string[] = [];
  if (answer.othersLosing > 0) {
    lines.push(
      `It's in ${used === 1 ? '1 playbook' : `${used} playbooks`}. ${answer.othersLosing} by other people lose it: the part shows as missing there, and their runs skip it.`,
    );
  }
  const names = answer.playbooksMadePrivate.map((playbook) => playbook.name);
  if (names.length > 0) {
    const one = names.length === 1;
    lines.push(
      `${names.join(', ')} ${one ? 'is' : 'are'} public, and a public playbook can't use a private page, so ${one ? 'it becomes' : 'they become'} private too.`,
    );
  }
  return {
    title: `Make "${name}" private?`,
    lines,
    note: null,
    confirmLabel: names.length > 0 ? 'Make both private' : 'Make private',
  };
}
