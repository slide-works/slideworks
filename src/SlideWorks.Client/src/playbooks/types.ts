// The Playbooks area's wire types (contract C3), mirroring the samples under src/contracts/screens/playbook*.json.
// Enums are camelCase strings and dates are pre-formatted strings.
export type PlaybookSharingLevel = 'private' | 'link' | 'named';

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
  sharing: PlaybookSharingLevel;
  // The owner's name on a shared row; null on the person's own.
  owner: string | null;
  updated: string;
};

export type PlaybooksView = { mine: PlaybookRowView[]; shared: PlaybookRowView[] };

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
  sharing: PlaybookSharingLevel;
  sharedWith: number;
  created: string;
  // Pre-worded by the server, e.g. "2 min ago, Claude via MCP".
  lastEdit: string;
  url: string;
};

// The body of POST, and of PUT with the revision the caller read. `template` is the template's ref, or null for none.
export type PlaybookWrite = {
  name: string;
  shortName: string;
  purpose: string;
  template: string | null;
  prompt: string;
  inputs: PlaybookInput[];
};

export type PlaybookSaveRequest = PlaybookWrite & { revision: number };

export type PlaybookSharingUpdate = { level: PlaybookSharingLevel; viewers?: string[] };

export type PlaybookTemplateWarning = {
  templateId: string;
  templateName: string;
  // The named viewers who cannot use the template.
  people: string[];
  // True only when the caller owns that template.
  canShareTemplate: boolean;
};

export type PlaybookSharingView = {
  level: PlaybookSharingLevel;
  viewers: string[];
  link: string;
  templateWarning: PlaybookTemplateWarning | null;
};

export type PlaybookPublicView = {
  id: string;
  name: string;
  owner: string;
  purpose: string;
  inputs: { name: string; required: boolean }[];
  templateName: string | null;
  prompt: string;
};

// A refused playbook call as the client hands it on: field is the form field the message belongs under, if any.
export type PlaybookFailure = {
  status: number;
  error: string | null;
  field: string | null;
  message: string;
};
