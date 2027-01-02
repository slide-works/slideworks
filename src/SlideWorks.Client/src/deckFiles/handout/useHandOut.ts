import { useRef, useState } from 'react';
import { useLiveSessionContext } from '../../live/LiveSessionProvider';
import { deckFileFailure, handOutDeckFile } from '../api';
import type { PresenterFile } from '../types';

// What both places for the hand-out card are given (C9).
export type HandOutSlotProps = {
  deckId: string;
  // PresenterView.files, or none.
  files: readonly PresenterFile[];
  // The number of the slide in front.
  slide: number;
  // The audience session's, never the connection's.
  sessionLive: boolean;
  // False while this screen may not press: another phone has control, or it is reconnecting.
  canPress: boolean;
};

export type HandOut = {
  // The files whose press is on its way.
  busy: ReadonlySet<string>;
  // Why a file's last press failed, by file id. A file's goes with its next press, and all of them when the slide
  // changes.
  messages: ReadonlyMap<string, string>;
  // Sends nothing while the same file's press is on its way.
  handOut(fileId: string): void;
  // The files with the ones handed out here marked so, until the session changes.
  asHandedOut(files: readonly PresenterFile[]): PresenterFile[];
};

// The press behind Hand out. Call it from a part that stays mounted while nothing is ahead: it remembers what was
// handed out here.
export function useHandOut(deckId: string, slide: number): HandOut {
  const session = useLiveSessionContext().liveView?.sessionId ?? null;
  const sending = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  // Each file handed out here, with the session it was pressed in.
  const [given, setGiven] = useState<ReadonlyMap<string, string | null>>(new Map());
  // Counts the slide changes, so an answer that arrives after one says nothing.
  const [at, setAt] = useState({ slide, visit: 0 });
  if (at.slide !== slide) setAt({ slide, visit: at.visit + 1 });
  const [failed, setFailed] = useState<ReadonlyMap<string, { text: string; visit: number }>>(
    new Map(),
  );

  const handOut = (fileId: string) => {
    if (sending.current.has(fileId)) return;
    sending.current.add(fileId);
    setBusy(new Set(sending.current));
    setFailed((before) => new Map([...before].filter(([id]) => id !== fileId)));
    const { visit } = at;
    const sent = () => {
      sending.current.delete(fileId);
      setBusy(new Set(sending.current));
    };
    handOutDeckFile(deckId, fileId).then(
      () => {
        sent();
        setGiven((before) => new Map(before).set(fileId, session));
      },
      (error: unknown) => {
        sent();
        const text = deckFileFailure(error).message;
        setFailed((before) => new Map(before).set(fileId, { text, visit }));
      },
    );
  };

  return {
    busy,
    messages: new Map(
      [...failed].flatMap(([id, { text, visit }]) => (visit === at.visit ? [[id, text]] : [])),
    ),
    handOut,
    asHandedOut: (files) =>
      files.map((file) => (given.get(file.id) === session ? { ...file, handedOut: true } : file)),
  };
}
