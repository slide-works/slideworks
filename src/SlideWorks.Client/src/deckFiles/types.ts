// What the server sends and takes for a deck's files (src/contracts/screens/deck-files.json).
export type DeckFileSlide = { id: string; number: number };

export type DeckFileView = {
  id: string;
  name: string;
  // The name's extension in capitals, or FILE.
  kind: string;
  // A label made on the server, such as 1.2 MB.
  size: string;
  audience: boolean;
  note: string | null;
  slides: DeckFileSlide[];
  version: number;
};

export type DeckFilesView = { items: DeckFileView[]; max: number; bytesMax: number };

// actor is the raw name, such as Claude: the screen words "You" and "Claude, for you" from actor, actorKind and isMe.
export type DeckFileVersion = {
  number: number;
  size: string;
  actor: string;
  actorKind: 'person' | 'agent';
  isMe: boolean;
  atLabel: string;
  inUse: boolean;
};

export type DeckFileDetail = { file: DeckFileView; versions: DeckFileVersion[] };

// A member left out stays; an empty note clears it.
export type DeckFileChange = { name?: string; note?: string; audience?: boolean };

// What a failed deck file call is, for the screen. status is 0 when the call never got an answer. file is the id of the file
// that already has the name, which only a refused upload gives.
export type DeckFileFailure = {
  status: number;
  error: string | null;
  file: string | null;
  message: string;
};

// A file as the presenter window and the remote see it (PresenterView.files). handedOut is for the open session.
export type PresenterFile = {
  id: string;
  name: string;
  size: string;
  audience: boolean;
  note: string | null;
  // The numbers of the slides it goes with.
  slides: number[];
  handedOut: boolean;
};

// A file on a guest's phone after or during the talk.
export type GuestFile = { id: string; name: string; kind: string; size: string };

// GET /api/join/{code}/files. until is a day, such as 4 January, once the session has ended.
export type GuestFilesView = { files: GuestFile[]; until: string | null };

// An address on the same origin that gives one file for 10 minutes.
export type GuestFileLink = { url: string };
