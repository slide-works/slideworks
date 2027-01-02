// Mirrors the API's view models (contract K4), one per screen. Their JSON examples
// are src/contracts/screens/*.json at the repo's src/ level. Dates arrive
// pre-formatted (`updatedLabel`, `atLabel`), never as ISO strings for the browser
// to parse — see .claude/skills/no-browser-datetime.
import type { AvatarView } from '@slideworks/core/me';
import type { CustomLayoutView } from '../slides/custom/layoutTree';
import type { SlideTimer } from '../countdown/types';
import type { SlideWheel } from '../wheel/types';
import type { PresenterFile } from '../deckFiles/types';
import type { LayoutName, Slots } from '../slides/slots';
import type { LookArt, LookExtra, LookFont, LookLogos, LookOrnament, TopBar } from './look';
import type { DeckPart } from './parts';

export type ActorKind = 'agent' | 'person';
export type Via = 'mcp' | 'web';
export type SharingLevel = 'private' | 'link' | 'named';
// Who can open a playbook or a page.
export type ItemVisibility = 'private' | 'public' | 'named';
// How a playbook or page is the reader's: their own, shared with them or their team, or someone else's public one.
export type ItemSource = 'yours' | 'shared' | 'public';
// How many people and teams an item is shared with, for its owner. Teams the directory deleted aren't counted.
export type SharingCounts = { people: number; teams: number };

// How a person is shown everywhere (AvatarView) and GET /api/me (MeView) live in the core, which the app shares.
export type { AvatarView, MeView } from '@slideworks/core/me';

// GET /api/signin/options: what the sign-in page offers. google is false while
// sign-in isn't set up on the server. password is true only while the server's
// app-store review account is on (SW-1147). proxy is true when identity-proxy
// sign-in is on; signOutUrl is the configured proxy sign-out URL or null.
export type SignInOptionsView = {
  google: boolean;
  password: boolean;
  proxy: boolean;
  signOutUrl: string | null;
};

// POST /api/signin/password: where to go now the session cookie is set.
export type PasswordSignInView = { returnTo: string };

// GET /api/admin/users?q=&page=
export type AdminUserRow = {
  id: string;
  name: string;
  email: string;
  pictureUrl: string | null;
  avatar: AvatarView;
  access: 'pending' | 'approved' | 'rejected';
  isAdmin: boolean;
  isSelf: boolean;
  requestedLabel: string;
  changedLabel: string | null;
  changedBy: string | null;
};

// One page of the matches: total counts them all, pendingCount and adminCount count everyone.
export type AdminUsersView = {
  users: AdminUserRow[];
  pendingCount: number;
  adminCount: number;
  total: number;
  page: number;
  pageSize: number;
};

export type LastChange = { actor: string; actorKind: ActorKind; via: Via; summary: string };

export type DeckRow = {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  slideCount: number;
  lastChange: LastChange | null;
  sharing: SharingLevel;
  viewerCount: number;
  teamCount: number;
  updatedLabel: string;
  playUrl: string;
  // Set only when the parent is a row in the same answer.
  parentId: string | null;
  // Null when parentId is set: a family's folder is its parent's.
  folderId: string | null;
  pinned: boolean;
  // ISO, UTC. Only for ordering a family that mixes own and shared rows, compared as text; labels come from the server.
  updatedAt: string;
  // The caller's deck is inside a parent that is no longer shared with them.
  hiddenParentId: string | null;
};

export type DeckAccessLevel = 'read' | 'write';

// through is a team's name when the access comes from that team and no email grant is as high, else null.
// canTakeOut says the caller owns the parent this deck is inside.
export type SharedDeckRow = Omit<DeckRow, 'hiddenParentId'> & {
  ownerName: string;
  ownerAvatar: AvatarView;
  access: DeckAccessLevel;
  through: string | null;
  canTakeOut: boolean;
};

// decksInside is the titles that come back with the deck, newest first.
export type DeletedDeckRow = {
  id: string;
  title: string;
  deletedLabel: string;
  decksInside: string[];
};

export type DeckTrashView = { decks: DeletedDeckRow[] };

// GET /api/decks/{id}/cover (deck-cover.json): the first slide, or the one `?slide=n` names, for a deck's picture. slide is null when the
// deck has none; deepDives are the later slides flagged deep_dive, which a divider lists.
export type DeckCoverView = {
  title: string;
  author: string | null;
  parts: DeckPart[];
  look: LookView;
  total: number;
  slide: DeckPlaySlide | null;
  deepDives: DeckPlaySlide[];
};

// One of the caller's own folders on the decks page.
export type DeckFolderView = { id: string; name: string };

// GET /api/decks
export type DecksLibraryView = {
  decks: DeckRow[];
  sharedWithMe: SharedDeckRow[];
  folders: DeckFolderView[];
  connect: { show: boolean; mcpUrl: string };
};

// A row on the decks page, own or shared: what every slot's `deck` prop is.
export type LibraryRow = (DeckRow & { own: true }) | (SharedDeckRow & { own: false });

// One flagged row for each row read, so it stays the same object for as long as that row does (DeckThumb keys a cover
// by it).
const flagged = new WeakMap<DeckRow | SharedDeckRow, LibraryRow>();

function once(row: DeckRow | SharedDeckRow, make: () => LibraryRow) {
  let made = flagged.get(row);
  if (!made) flagged.set(row, (made = make()));
  return made;
}

// The rows of the library, each saying whose it is, in the server's order. The one place the flag is set.
export function libraryLists(view: DecksLibraryView | null) {
  return {
    own: (view?.decks ?? []).map((row) => once(row, () => ({ ...row, own: true }))),
    shared: (view?.sharedWithMe ?? []).map((row) => once(row, () => ({ ...row, own: false }))),
  };
}

// Every row of the library, own then shared.
export function libraryRows(view: DecksLibraryView): LibraryRow[] {
  const { own, shared } = libraryLists(view);
  return [...own, ...shared];
}

// PUT /api/decks/{id}/parent. All three fields are sent: fromParentId is the parent the caller last saw.
export type DeckMoveRequest = {
  parentId: string | null;
  folderId: string | null;
  fromParentId: string | null;
};

// previousParentId and previousFolderId are what Undo sends back; newAccess is set when the move opened the deck to more
// people (deck-move.json).
export type DeckMoveResult = {
  parentId: string | null;
  previousParentId: string | null;
  previousFolderId: string | null;
  newAccess: SharingSummary | null;
};

// A deck inside a parent, on the parent's deck page. mine is false for another person's deck.
export type DeckInsideRow = { id: string; title: string; mine: boolean };

export type SharingSummary = { level: SharingLevel; viewerCount: number; teamCount: number };

// One variant per layout, so narrowing on `layout` narrows `slots`.
type WithSlots<Common> = {
  [L in LayoutName]: Common & { layout: L; slots: Slots[L] };
}[LayoutName];

export type DeckPageSlide = WithSlots<{
  // The slide's own id, which is how a file is linked to it.
  id: string;
  number: number;
  part: number | null;
  deepDive: boolean;
  // The surface the slide is drawn on: the one it stores, else its layout's own. Optional so a slide built by hand
  // can leave it out; the renderer then uses the layout's own surface.
  surface?: 'light' | 'dark';
  headline: string | null;
  steps: number;
  notes: string | null;
  link: string;
  // Left off when the slide has no timer.
  timer?: SlideTimer;
}>;

export type ActivityRow = {
  actor: string;
  actorKind: ActorKind;
  via: Via;
  tool: string | null;
  summary: string;
  atLabel: string;
  // True for a person's entry made by the person looking at the page.
  isMe: boolean;
  // The person's, or for an agent its presenter's; null when the entry has no user.
  avatar: AvatarView | null;
};

// GET /api/decks/{id}. Activity is newest first, at most 50 entries.
export type DeckPageView = {
  id: string;
  slug: string;
  title: string;
  author: string | null;
  isOwner: boolean;
  canEdit: boolean;
  // IDeckAccess.CanCommentAsync (SW-2070). The deck page is for editors only, so this is true in practice today.
  canComment: boolean;
  access: 'owner' | DeckAccessLevel;
  playUrl: string;
  join: JoinView;
  sharing: SharingSummary;
  revision: number;
  look: DeckPageLook;
  parts: DeckPart[];
  slides: DeckPageSlide[];
  activity: ActivityRow[];
  findings: SlideFinding[];
  talkMinutes: number | null;
  ownerName: string;
  ownerAvatar: AvatarView;
  // Empty for anyone but the owner.
  decksInside: DeckInsideRow[];
  files: DeckFilesView;
};

// Never carries speaker notes.
export type DeckPlaySlide = WithSlots<{
  number: number;
  part: number | null;
  deepDive: boolean;
  // The surface the slide is drawn on: the one it stores, else its layout's own. Optional so a slide built by hand
  // can leave it out; the renderer then uses the layout's own surface.
  surface?: 'light' | 'dark';
  steps: number;
  // Left off when the slide has no timer.
  timer?: SlideTimer;
  // Left off when the slide isn't a wheel, and on a guest's slide.
  wheel?: SlideWheel;
}>;

// How the room reaches a deck (SW-5 J1), on the play view, the deck page and the render page. code is the deck's
// standing six digits, codeLabel the same in two triples, joinUrl what the QR code holds, hostLabel what a slide
// prints, and live whether a session is open.
export type JoinView = {
  code: string;
  codeLabel: string;
  joinUrl: string;
  hostLabel: string;
  live: boolean;
};

// GET /api/play/{id}, and the shape of src/contracts/sample-deck.json.
export type DeckPlayView = {
  id: string;
  slug: string;
  title: string;
  author: string | null;
  parts: DeckPart[];
  look: LookView;
  join: JoinView;
  // True only for the signed-in person who owns the deck; the player asks the live session only when it is true.
  isOwner: boolean;
  slides: DeckPlaySlide[];
  // True only for a signed-in person who isn't isOwner and is named on a deck that isn't private: the deck is under
  // Shared with you on their Decks page.
  sharedWithMe: boolean;
  // IDeckAccess.CanCommentAsync (SW-2070). Always false on the render API and the draft/preview path, which have no
  // real viewer to check it against.
  canComment: boolean;
};

// A reply on a feedback thread (SW-2070). Always approved; replies cannot themselves be replied to.
export type FeedbackReply = {
  id: string;
  authorName: string;
  byAgent: boolean;
  // True for a person's reply made by the person looking at the page.
  isMe: boolean;
  body: string;
  atLabel: string;
};

// A top-level piece of feedback on a slide (SW-2070).
export type FeedbackThread = {
  id: string;
  authorName: string;
  byAgent: boolean;
  isMe: boolean;
  body: string;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  // Set only when approvalStatus is 'rejected'.
  rejectionReason: string | null;
  resolved: boolean;
  atLabel: string;
  replies: FeedbackReply[];
};

export type DeckFeedbackSlide = { slide: number; threads: FeedbackThread[] };

// GET /api/decks/{id}/feedback, and every feedback write route's response and the feedbackChanged event's view
// (SW-2070). Feedback on a deleted slide is left out; slides with no feedback are left out too.
export type DeckFeedbackView = { slides: DeckFeedbackSlide[] };

export type SharingChange = { actor: string; actorKind: ActorKind; atLabel: string };

// GET and PUT /api/decks/{id}/sharing
export type SharingView = {
  level: SharingLevel;
  viewers: string[];
  link: string;
  lastChange: SharingChange | null;
  owner: SharingOwner;
  people: SharingPerson[];
  teams: SharingTeamView[];
  // Null when no team directory is set up.
  directory: DirectoryView | null;
  // How many live decks are inside this one.
  decksInside: number;
  // What the deck's parent adds, when it opens the deck to anyone. title is null when the parent is hidden from the owner.
  inside: { title: string | null; sharing: SharingSummary } | null;
};

// name and avatar are null for an email with no account.
export type SharingOwner = { email: string; name: string; avatar: AvatarView };
export type SharingPerson = {
  email: string;
  name: string | null;
  avatar: AvatarView | null;
  access: DeckAccessLevel;
};

// The PUT /api/decks/{id}/sharing body.
export type SharingRequest = { level: SharingLevel; viewers: string[] };

// The same PUT with each person's access instead of plain viewers (each read). Teams left out keeps the teams.
export type SharingPeopleRequest = {
  level: SharingLevel;
  people: SharingPersonUpdate[];
  teams?: SharingTeamUpdate[];
};

export type SharingPersonUpdate = { email: string; access: DeckAccessLevel };
export type SharingTeamUpdate = { id: string; access: DeckAccessLevel };

// The team directory as people who share see it. lastRead is pre-worded, and null before the first good sync; stale
// says the newest finished sync didn't work.
export type DirectoryView = { name: string; lastRead: string | null; stale: boolean };

// A team on a share list. gone means the directory deleted it, so it gives nobody access until it comes back.
export type SharingTeamView = {
  id: string;
  name: string;
  access: DeckAccessLevel;
  people: number;
  peopleWhenShared: number;
  gone: boolean;
};

// GET and PUT /api/playbooks/{id}/sharing and /api/pages/{id}/sharing (item-sharing.json). everyone is null on a page.
export type ItemSharingView = {
  level: ItemVisibility;
  everyone: DeckAccessLevel | null;
  people: SharingPerson[];
  teams: SharingTeamView[];
  directory: DirectoryView | null;
  owner: SharingOwner;
  link: string;
  server: string;
  // The playbook owner's own pages in it that aren't Public; empty on a page.
  privatePages: string[];
};

// The PUT body. everyone and teams left out keep what is there. makePagesPublic is for playbooks, confirm for pages.
export type ItemSharingUpdate = {
  level: ItemVisibility;
  everyone?: DeckAccessLevel;
  people: SharingPersonUpdate[];
  teams?: SharingTeamUpdate[];
  makePagesPublic?: boolean;
  confirm?: boolean;
};

// applied is false when a change that needs confirm came without it, and nothing was written.
export type ItemSharingResult = {
  applied: boolean;
  othersLosing: number;
  playbooksMadePrivate: { id: string; name: string }[];
  sharing: ItemSharingView;
};

// GET /api/teams?query= (team-search.json).
export type TeamRowView = { id: string; name: string; people: number };
export type TeamSearchView = { directory: DirectoryView | null; teams: TeamRowView[] };

// GET /api/teams/{id}/people (team-people.json): the first 500 of total.
export type TeamPersonView = { email: string; name: string | null };
export type TeamPeopleView = { id: string; name: string; total: number; people: TeamPersonView[] };

// POST /api/teams/overlap: which of these emails are on which of these teams.
export type TeamOverlapRequest = { teams: string[]; emails: string[] };
export type TeamOverlapView = { overlap: { team: string; email: string }[] };

// GET and PUT /api/admin/usage (SW-2307): the admin's switch for usage counts. lockedOff: the server's own setting turns
// them off, whatever the switch says.
export type AdminUsageView = { on: boolean; lockedOff: boolean; collector: string };

// GET /api/admin/directory (admin-directory.json). Every sentence-like value is worded by the server.
export type AdminDirectoryView = {
  state: 'off' | 'waiting' | 'running' | 'ok' | 'failed';
  name: string | null;
  teams: number;
  people: number;
  lastSynced: string | null;
  nextSync: string | null;
  problem: string | null;
  runs: AdminDirectoryRun[];
};
export type AdminDirectoryRun = {
  at: string;
  result: 'running' | 'synced' | 'failed' | 'refused';
  teams: string;
  people: string;
  message: string | null;
};

// GET /api/admin/backups (admin-backups.json), also the answer of a save and of "Back up now". Every time and sentence is
// worded by the server, and no secret is ever sent.
export type AdminBackupsView = {
  state: 'notSetUp' | 'locked' | 'running' | 'failing' | 'overdue' | 'neverRun' | 'ok';
  detail: string;
  canRun: boolean;
  files: BackupFilesView;
  settings: BackupSettingsView | null;
  schedule: BackupScheduleView;
  regions: BackupRegionView[];
  runs: BackupRunView[];
};
export type BackupFilesView = { included: boolean; note: string };
export type BackupSettingsView = {
  enabled: boolean;
  destination: BackupDestinationView;
  keep: number;
  passphrase: { number: number; set: string };
  saved: string;
};
export type BackupDestinationView = {
  provider: 's3' | 'folder';
  s3: BackupS3View | null;
  folder: BackupFolderView | null;
};
export type BackupS3View = {
  region: string;
  endpointUrl: string | null;
  bucket: string;
  prefix: string;
  forcePathStyle: boolean;
  accessKeyId: string | null;
  hasSecretKey: boolean;
};
export type BackupFolderView = { path: string };
// POST /api/admin/backups/schedule answers this too.
export type BackupScheduleView = {
  cron: string;
  error: string | null;
  text: string | null;
  next: string[];
};
export type BackupRegionView = { code: string; name: string };
export type BackupRunView = {
  at: string;
  scheduled: boolean;
  by: string | null;
  result: 'running' | 'done' | 'failed';
  took: string | null;
  size: string | null;
  files: string | null;
  passphrase: number;
  deleted: boolean;
  message: string | null;
};

// PUT /api/admin/backups. A null passphrase keeps the saved one.
export type BackupSettingsInput = {
  enabled: boolean;
  destination: BackupDestinationInput;
  cron: string;
  keep: number;
  passphrase: string | null;
};
// POST /api/admin/backups/test. A null secretKey keeps the saved one and '' clears it; no
// accessKeyId always clears it.
export type BackupDestinationInput = {
  provider: 's3' | 'folder';
  s3: {
    region: string;
    endpointUrl: string | null;
    bucket: string;
    prefix: string;
    forcePathStyle: boolean;
    accessKeyId: string | null;
    secretKey: string | null;
  } | null;
  folder: BackupFolderView | null;
};
export type BackupTestView = { ok: boolean; message: string };
export type BackupScheduleInput = { cron: string };

// GET and PUT /api/decks/{id}/corrections (SW-1149 C3): the deck's heard-to-meant list for subtitles, in order, up to 30
// technical-looking terms from its slides to offer, and the most pairs a deck holds. Sample: deck-corrections.json.
export type DeckCorrection = { heard: string; meant: string };
export type DeckCorrectionsView = {
  corrections: DeckCorrection[];
  suggestions: string[];
  max: number;
};

// The PUT body: replaces the whole list in the given order.
export type PutDeckCorrectionsRequest = { corrections: DeckCorrection[] };

// A refused PUT's 400 body. message is for logs and agents; the client words what a person sees.
export type DeckCorrectionsErrorCode =
  'too_many_corrections' | 'correction_empty' | 'correction_too_long' | 'duplicate_heard';
export type DeckCorrectionsError = { error: DeckCorrectionsErrorCode; message: string };

// POST /api/decks body, and its 201 result.
export type CreateDeckRequest = { title: string; template?: string; palette?: string };
export type CreateDeckResult = { id: string; slug: string; playUrl: string };

// GET /api/oauth/consent/{id}: the consent screen for an agent's authorize request.
// returnsTo is where the answer goes: a redirect's host and port (localhost:33418) or an
// app's own scheme (cursor://anysphere.cursor-mcp). clientName is self-chosen; returnsTo isn't.
export type ConsentView = { clientName: string; scope: string; returnsTo: string };

// POST /api/oauth/consent/{id} body, and its result: where the browser goes next.
export type ConsentDecisionRequest = { approve: boolean };
export type ConsentDecisionView = { redirect: string };

// The look (SW-2 L6): a deck's template and palette, resolved by the server.
// Palette token keys are the --sw-<key> CSS custom properties without the
// prefix (D10); the server always sends every token resolved, so the client
// never looks a palette up by name.
export type PaletteTokenKey =
  | 'paper'
  | 'card'
  | 'chip'
  | 'grid'
  | 'ink'
  | 'muted'
  | 'accent'
  | 'accent-2'
  | 'accent-dark'
  | 'accent-light'
  | 'accent-glow'
  | 'accent-past'
  | 'on-accent'
  | 'good'
  | 'good-soft'
  | 'good-ink'
  | 'bad'
  | 'bad-soft'
  | 'bad-ink'
  | 'warn'
  | 'warn-soft'
  | 'warn-ink'
  | 'dd'
  | 'on-dd'
  | 'dd-on-night'
  | 'night'
  | 'night-ink'
  | 'night-2'
  | 'night-muted'
  | 'night-line'
  | 'night-glow'
  | 'number-from'
  | 'number-to'
  | 'stamp'
  | 'panel-accent'
  | 'panel-accent-ink'
  | 'panel-positive'
  | 'panel-positive-ink'
  | 'panel-negative'
  | 'panel-negative-ink'
  | 'panel-inverse'
  | 'panel-inverse-ink';

export type PaletteTokens = Record<PaletteTokenKey, string>;

export type FooterMode = 'author' | 'date' | 'off';

export type TemplateChrome = {
  tracker: boolean;
  footer: FooterMode;
  progress: boolean;
  deepDivesOnDivider: boolean;
  draft: boolean;
};

// head and body are font family names; headTracking is a CSS length.
export type TemplateType = { head: string; body: string; headWeight: number; headTracking: string };

// Radii in px; shadow is a CSS box-shadow.
export type TemplateShape = {
  radius: { sm: number; md: number; lg: number; xl: number };
  shadow: string;
};

export type Ornament = 'dots' | 'none';

// A deck's template in a LookView. chrome is the effective chrome, after the
// deck's overrides.
export type LookTemplate = {
  name: string;
  label: string;
  layouts: LayoutName[];
  chrome: TemplateChrome;
  type: TemplateType;
  shape: TemplateShape;
  ornament: Ornament;
  titleArt: string | null;
};

export type LookPalette = { name: string; label: string; tokens: PaletteTokens };

// Image URLs are root-relative (/api/images/{id}). logo is the deck's own; fonts,
// logos, art, ornament, extras and customLayouts are what its template brings
// (SW-50 T7), all empty for a built-in.
export type LookView = {
  template: LookTemplate;
  palette: LookPalette;
  logo: { url: string } | null;
  fonts: LookFont[];
  logos: LookLogos;
  art: LookArt;
  ornament: LookOrnament;
  // The deck's override, else the template's.
  topBar: TopBar;
  // What the deck stores: a built-in's name or an uploaded template's tpl_… id,
  // the version the deck is pinned to and the template's latest (null on a built-in).
  templateRef: string;
  templateVersion: number | null;
  latestVersion: number | null;
  extras: LookExtra[];
  customLayouts: CustomLayoutView[];
  // True when the deck's template could not be resolved and the default look stands in.
  templateMissing: boolean;
  draft: boolean;
  footerDateLabel: string;
  // Whether the join bar (the small QR and code on every slide while live) is on (SW-5 J6).
  joinBar: boolean;
  // Whether the big screen shows the speaker's live subtitles (SW-884 L3, D31).
  captions: boolean;
};

// A deck's own chrome settings over its template's; a missing or null key
// means the template's default.
export type ChromeOverrides = {
  tracker?: boolean | null;
  footer?: FooterMode | null;
  progress?: boolean | null;
  // Plain boolean, off by default (SW-5 D5): not an override of a template value.
  joinBar?: boolean;
  captions?: boolean;
  // The language the big screen shows the speaker's words in; null for the words as heard.
  captionsLanguage?: string | null;
  topBar?: TopBar | null;
};

export type ContrastPair =
  | 'body'
  | 'secondary'
  | 'card-bold'
  | 'headline-accent'
  | 'on-accent'
  | 'on-accent-2'
  | 'deep-dive-pill'
  | 'panel-accent'
  | 'panel-positive'
  | 'panel-negative'
  | 'panel-inverse'
  | 'badge-positive'
  | 'badge-negative'
  | 'dark-subtitle'
  | 'soft-accent'
  | 'soft-inverse'
  | 'deep-dive-list'
  | 'dark-kicker'
  | 'dark-chrome'
  | 'dark-soft-accent'
  | 'dark-soft-positive'
  | 'dark-soft-negative'
  | 'pin-solid-accent'
  | 'pin-solid-positive'
  | 'pin-solid-negative';

// A palette's contrast check: whether every pair meets its bar, and the pair
// closest to (or furthest below) its bar.
export type ContrastSummary = {
  pass: boolean;
  lowest: { pair: ContrastPair; ratio: number; bar: number };
};

// The deck page's look: the LookView plus the deck's overrides and its palette's contrast.
export type DeckPageLook = LookView & {
  chromeOverrides: ChromeOverrides;
  contrast: ContrastSummary;
};

// GET /api/looks: the templates the caller may pick (the built-ins, their own
// and the ones shared with them) and the palettes (D20, SW-50 T4).
export type LooksTemplate = {
  name: string;
  label: string;
  purpose: string;
  isDefault: boolean;
  layouts: LayoutName[];
  chrome: TemplateChrome;
  outline: string[];
  type: TemplateType;
  shape: TemplateShape;
  ornament: Ornament;
  titleArt: string | null;
  // The palette a locking template forces, or null.
  lockedPalette: string | null;
  // What a deck stores: a built-in's name or an uploaded template's tpl_… id.
  ref: string;
  // The latest published version; null on a built-in.
  version: number | null;
  builtIn: boolean;
  // Who uploaded it; null on a built-in and on the caller's own.
  owner: string | null;
  // The accent bar across the top, as a deck on this template would draw it.
  topBar: TopBar;
};

export type LooksPalette = {
  name: string;
  label: string;
  isDefault: boolean;
  swatch: string[];
  tokens: PaletteTokens;
  contrast: ContrastSummary;
};

export type LooksView = { templates: LooksTemplate[]; palettes: LooksPalette[] };

// The PUT /api/decks/{id}/look body. Each key left out stays as it is; a null
// logo removes it, and a null chrome key resets it to the template's default.
export type LookChangeRequest = {
  template?: string;
  templateVersion?: number | 'latest';
  palette?: string;
  logo?: string | null;
  draft?: boolean;
  chrome?: ChromeOverrides;
};

// Its 200 result. warnings name slides whose layout the template doesn't list.
export type LookChangeResult = { look: DeckPageLook; warnings: string[] };

// GET /api/render/{id}/card. A generic card has a null title, subtitle and author.
export type CardView = {
  generic: boolean;
  kicker: string | null;
  title: string | null;
  subtitle: string | null;
  author: string | null;
  slideCount: number;
  host: string;
  look: LookView;
};

// POST /api/decks/{id}/images body, and its 201 result (the same as upload_image's).
export type ImageUploadRequest = { name: string; contentType: string };
export type ImageUploadResult = {
  image: string;
  uploadUrl: string;
  method: 'PUT';
  expiresInSeconds: number;
};

// Every error body.
export type ApiErrorBody = { error: string };

// SW-4's screens, appended (P3, P4).
import type { PresentationRole } from '../presentation/types';

// GET /api/decks/{id}/presenter (P3), owner only: the play view's fields plus
// each slide's notes (plain text: "**bold**" and "- " lines are the only markup,
// rendered by NotesText) and headline, the talk length, and the audience and
// phone URLs (absolute).
export type PresenterSlide = WithSlots<{
  number: number;
  part: number | null;
  deepDive: boolean;
  // The surface the slide is drawn on: the one it stores, else its layout's own. Optional so a slide built by hand
  // can leave it out; the renderer then uses the layout's own surface.
  surface?: 'light' | 'dark';
  steps: number;
  notes: string | null;
  headline: string | null;
  // Left off when the slide has no timer.
  timer?: SlideTimer;
  // Left off when the slide isn't a wheel, and on a guest's slide.
  wheel?: SlideWheel;
}>;

export type PresenterView = {
  id: string;
  slug: string;
  title: string;
  author: string | null;
  parts: DeckPart[];
  look: LookView;
  join: JoinView;
  slides: PresenterSlide[];
  talkMinutes: number | null;
  audienceUrl: string;
  remoteUrl: string;
  screenCaptions: ScreenCaptions;
  // Left off when the deck has no files (SW-569 C9).
  files?: PresenterFile[];
};

// The language the big screen shows the speaker's words in (null: as heard) and the ones it can be set to: the deck's
// primary and translation languages, none while translations are off. On the presenter view and the live view.
export type ScreenCaptions = { language: string | null; languages: string[] };

// GET /api/presentations (P4): the signed-in person's live presentations, newest
// first. Text only; startedLabel is pre-formatted by the server.
export type LiveWindow = { role: PresentationRole; label: string };

export type LivePresentation = {
  deckId: string;
  title: string;
  slide: number;
  total: number;
  startedLabel: string;
  windows: LiveWindow[];
  // The display name of the phone holding control, or null (D41).
  inControl: string | null;
};

export type LivePresentationsView = { presentations: LivePresentation[] };

// SW-3's visual check (K1, K2): one problem found on a slide.
export type FindingRule =
  | 'overflow'
  | 'smallText'
  | 'lowContrast'
  | 'textOnImage'
  | 'imageNotLoaded'
  | 'imageLowResolution'
  | 'renderFailed'
  | 'fit'
  | 'layoutOutsideTemplate'
  | 'genericAlt';

export type FindingSeverity = 'error' | 'warning' | 'note';

export type SlideFinding = {
  slide: number;
  rule: FindingRule;
  severity: FindingSeverity;
  source: 'measured' | 'stored';
  where: string;
  message: string;
  // The language the slide was checked in; null while the deck's translations are off, and always null on the deck page.
  // The browser never sets it: the server stamps it.
  language: string | null;
};

export type DeckChecksView = {
  deck: string;
  slides: number[];
  // The language codes checked, in the order checked; empty while translations are off.
  languages: string[];
  findings: SlideFinding[];
  measured: boolean;
  error: string | null;
};

// SW-173's print view, appended (P1).
import type { OpenTextEvent, WordCloudEvent } from '../openResponses/types';
import type { PollPhase, PollPick } from '../polls/types';
import type { QuestionAsk, QuestionResults } from '../questions/types';
import type { DeckFilesView } from '../deckFiles/types';

// One poll or question slide's newest opened round in the newest session: PollScreen plus the slide. Counts are always filled (only
// a person who can present downloads the PDF); max is null unless pick is upTo, correct is null unless answerShown.
export type DeckPrintPoll = {
  slide: number;
  phase: PollPhase;
  number: number;
  answered: number;
  counts: number[];
  answerShown: boolean;
  correct: number | null;
  pick: PollPick;
  max: number | null;
  answers: 'choice' | 'text' | 'cloud';
  replies: string[];
  words: { text: string; count: number }[];
  // On a question's slide only: counts is then empty, and the results are there whatever the room may see.
  ask?: QuestionAsk;
  results?: QuestionResults;
  // A guess's real number, once shown.
  answer?: number;
};

export type DeckPrintQaQuestion = { number: number; text: string; votes: number };

// The newest Q&A round: phase is closed once the round has been closed, else open; top is the five with most votes.
export type DeckPrintQa = { phase: 'open' | 'closed'; total: number; top: DeckPrintQaQuestion[] };

// One quiz slide's final leaderboard in the last talk: the first ten rows, best first, and `more` players after them.
export type DeckPrintQuiz = {
  slide: number;
  scoring: 'speed' | 'accuracy';
  rows: { place: number; name: string; points: number; timeMs: number }[];
  more: number;
};

// GET /api/render/{id}/print (a Print render token): the play view and the last talk's results.
export type DeckPrintView = {
  deck: DeckPlayView;
  polls: DeckPrintPoll[];
  wordClouds: WordCloudEvent[];
  openTexts: OpenTextEvent[];
  qa: DeckPrintQa | null;
  quizzes: DeckPrintQuiz[];
};
