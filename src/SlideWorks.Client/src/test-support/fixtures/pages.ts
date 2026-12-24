// The Pages area's screen samples (src/contracts/screens), typed as the client's views. The server's shape tests check
// its real responses against the same files.
import pageEditorJson from '@contracts/screens/page-editor.json' with { type: 'json' };
import pagesJson from '@contracts/screens/pages.json' with { type: 'json' };
import type { PageEditorView, PagesView } from '../../playbooks/pages/types';
import type { Widen } from './widen';

// The sample lists other people's public pages before the person's own, which is not the real order (the server lists the
// person's own first); group rows by `owner` (null is Yours) and never rely on this order.
export const pages = pagesJson satisfies Widen<PagesView> as PagesView;
export const pageEditor = pageEditorJson satisfies Widen<PageEditorView> as PageEditorView;
