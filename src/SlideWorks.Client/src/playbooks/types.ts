// The Playbooks area's wire types (contract C3), mirroring the samples under src/contracts/screens/playbook*.json.
// Enums are camelCase strings and dates are pre-formatted strings.
import type { ItemSource, ItemVisibility, SharingCounts } from '../api/types';

export type PlaybookVisibility = ItemVisibility;

export type PlaybookTemplateReason = 'notShared' | 'archived' | 'missing';

export type PlaybookTemplateView = {
  ref: string;
  name: string;
  usable: boolean;
  reason: PlaybookTemplateReason | null;
};

export type PlaybookInput = {
  name: string;
  description: string;
  required: boolean;
  example: string;
};

export type PlaybookRowView = {
  id: string;
  shortName: string;
  name: string;
  purpose: string;
  template: PlaybookTemplateView | null;
  requiredInputs: number;
  optionalInputs: number;
  visibility: PlaybookVisibility;
  parts: PlaybookPartsSummary;
  // The owner's name on a public row; null on the person's own.
  owner: string | null;
  updated: string;
  source: ItemSource;
  canEdit: boolean;
  everyoneCanEdit: boolean;
  // A team's name when the reader's access comes from it, else null.
  through: string | null;
  // For the owner; null for everyone else.
  shared: SharingCounts | null;
};

// A row's parts at a glance: page parts, whether the playbook has its own text, and page parts missing for the reader, and
// the files its pages bring.
export type PlaybookPartsSummary = {
  pages: number;
  ownText: boolean;
  missing: number;
  files: number;
};

// GET /api/playbooks/counts: how many the person can see of each, for the tabs.
export type PlaybookCountsView = { playbooks: number; pages: number };

// The one-time notice about the old sharing levels; the server words the lines.
export type PlaybookNoticeView = { lines: string[] };

export type PlaybooksView = {
  mine: PlaybookRowView[];
  public: PlaybookRowView[];
  notice: PlaybookNoticeView | null;
  sharedWithMe: PlaybookRowView[];
};

export type PlaybookPartMissing = {
  why: 'private' | 'deleted' | 'notShared';
  since: string | null;
};

// A prompt part sets only `kind` and `length`. A missing page's visibility, revision and length are null. Its shortName is
// null too once the page went private, for the owner as well, and one that isn't shared with the reader has no name.
export type PlaybookPartView = {
  kind: 'page' | 'prompt';
  pageId: string | null;
  shortName: string | null;
  name: string | null;
  owner: string | null;
  visibility: PlaybookVisibility | null;
  revision: number | null;
  length: number | null;
  missing: PlaybookPartMissing | null;
  // How many files the page holds; null for the own text and a missing page.
  files: number | null;
  // Pre-worded by the server, e.g. "3 days ago"; null when there are no files.
  filesChanged: string | null;
  // The page's one line; null for the own text and a missing page.
  purpose: string | null;
};

// A part in a save: a page by id, or the playbook's own text (no page id).
export type PlaybookPartWrite = { kind: 'page' | 'prompt'; pageId?: string };

export type PlaybookJoinedView = { text: string; length: number; parts: number; missing: number };

export type PlaybookEditorView = {
  id: string;
  name: string;
  shortName: string;
  purpose: string;
  template: PlaybookTemplateView | null;
  prompt: string;
  inputs: PlaybookInput[];
  revision: number;
  canEdit: boolean;
  owner: string | null;
  visibility: PlaybookVisibility;
  parts: PlaybookPartView[];
  created: string;
  // Pre-worded by the server, e.g. "2 min ago, Claude via MCP".
  lastEdit: string;
  url: string;
  source: ItemSource;
  isOwner: boolean;
  everyoneCanEdit: boolean;
  through: string | null;
  shared: SharingCounts | null;
};

// The body of POST, and of PUT with the revision the caller read. `template` is the template's ref, or null for none.
export type PlaybookWrite = {
  name: string;
  shortName: string;
  purpose: string;
  template: string | null;
  prompt: string;
  inputs: PlaybookInput[];
  // Left out on a save keeps the parts (create: the own text alone).
  parts?: PlaybookPartWrite[];
  makePagesPublic?: boolean;
};

export type PlaybookSaveRequest = PlaybookWrite & { revision: number };

// A refused playbook call as the client hands it on: field is the form field the message belongs under, if any.
export type PlaybookFailure = {
  status: number;
  error: string | null;
  field: string | null;
  message: string;
};
