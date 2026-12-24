// The Pages area's wire types (contract C2), mirroring the samples under src/contracts/screens/page*.json.
// Enums are camelCase strings and dates are pre-formatted strings.
import type { ItemSource, ItemVisibility, SharingCounts } from '../../api/types';

export type PageVisibility = ItemVisibility;

export type PageScope = 'all' | 'yours' | 'public';

export type PageFileView = {
  id: string;
  name: string;
  bytes: number;
  isText: boolean;
  sha256: string;
  // Pre-worded by the server, e.g. "3 days ago, Sam Rivera via the web".
  changed: string;
};

export type PageRowView = {
  id: string;
  shortName: string;
  name: string;
  purpose: string;
  visibility: PageVisibility;
  // The owner's display name on someone else's page; null on the person's own.
  owner: string | null;
  usedIn: { playbooks: number; yours: number };
  length: number;
  updated: string;
  // How many files the page holds.
  files: number;
  canEdit: boolean;
  // A team's name when the reader's access comes from it, else null.
  through: string | null;
  // For the owner; null for everyone else.
  shared: SharingCounts | null;
  source: ItemSource;
};

// Own pages first, then other people's public pages. The cursor is opaque; null means the last page.
export type PagesView = { pages: PageRowView[]; nextCursor: string | null };

export type PageUsedIn = { yours: PageUsedInYours[]; others: number };
export type PageUsedInYours = { id: string; name: string; visibility: PageVisibility };

export type PageEditorView = {
  id: string;
  name: string;
  shortName: string;
  purpose: string;
  text: string;
  visibility: PageVisibility;
  revision: number;
  canEdit: boolean;
  owner: string | null;
  usedIn: PageUsedIn;
  created: string;
  // Pre-worded by the server, e.g. "2 min ago, Claude via MCP".
  lastEdit: string;
  url: string;
  // The public URL's host, such as slideworks.example.
  server: string;
  files: PageFileView[];
  source: ItemSource;
  isOwner: boolean;
  through: string | null;
  shared: SharingCounts | null;
};

export type PageWrite = {
  name: string;
  shortName: string;
  purpose: string;
  text: string;
  // The whole list of file ids, in order; left out keeps the files.
  files?: string[];
};

// The body of PUT: the form and the revision the caller loaded; a newer revision on the server is 409.
export type PageUpdateRequest = PageWrite & { revision: number };

export type PageVisibilityRequest = { visibility: PageVisibility; confirm: boolean };

export type PageVisibilityView = {
  visibility: PageVisibility;
  applied: boolean;
  othersLosing: number;
  playbooksMadePrivate: { id: string; name: string }[];
};

// What a failed page call is, for the screen. `status` is 0 when the call never got an answer.
export type PageFailure = {
  status: number;
  error: string | null;
  field: string | null;
  message: string;
};
