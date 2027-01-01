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
export type DeckFileChange = { name?: string; note?: string };

// What a failed deck file call is, for the screen. status is 0 when the call never got an answer. file is the id of the file
// that already has the name, which only a refused upload gives.
export type DeckFileFailure = {
  status: number;
  error: string | null;
  file: string | null;
  message: string;
};
