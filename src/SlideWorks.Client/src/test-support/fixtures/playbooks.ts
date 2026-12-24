// The Playbooks area's screen samples (src/contracts/screens), typed as the client's views. The server's shape tests check
// its real responses against the same files.
import playbookEditorJson from '@contracts/screens/playbook-editor.json' with { type: 'json' };
import playbookJoinedJson from '@contracts/screens/playbook-joined.json' with { type: 'json' };
import playbooksJson from '@contracts/screens/playbooks.json' with { type: 'json' };
import type { PlaybookEditorView, PlaybookJoinedView, PlaybooksView } from '../../playbooks/types';
import type { Widen } from './widen';

export const playbooks = playbooksJson satisfies Widen<PlaybooksView> as PlaybooksView;
export const playbookEditor =
  playbookEditorJson satisfies Widen<PlaybookEditorView> as PlaybookEditorView;
export const playbookJoined =
  playbookJoinedJson satisfies Widen<PlaybookJoinedView> as PlaybookJoinedView;
