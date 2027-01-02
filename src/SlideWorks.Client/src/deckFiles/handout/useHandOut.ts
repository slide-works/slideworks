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
  // Why the last press failed, and for which file. Gone with the next press, and when the slide changes.
  message: { file: string; text: string } | null;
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
  const [given, setGiven] = useState<{ session: string | null; ids: ReadonlySet<string> }>({
    session: null,
    ids: new Set(),
  });
  // Counts the slide changes, so an answer that arrives after one says nothing.
  const [at, setAt] = useState({ slide, visit: 0 });
  if (at.slide !== slide) setAt({ slide, visit: at.visit + 1 });
  const [failed, setFailed] = useState<{ file: string; text: string; visit: number } | null>(null);

  const handOut = (fileId: string) => {
    if (sending.current.has(fileId)) return;
    sending.current.add(fileId);
    setBusy(new Set(sending.current));
    setFailed(null);
    const { visit } = at;
    const sent = () => {
      sending.current.delete(fileId);
      setBusy(new Set(sending.current));
    };
    handOutDeckFile(deckId, fileId).then(
      () => {
        sent();
        setGiven((before) => ({
          session,
          ids: new Set([...(before.session === session ? before.ids : []), fileId]),
        }));
      },
      (error: unknown) => {
        sent();
        setFailed({ file: fileId, text: deckFileFailure(error).message, visit });
      },
    );
  };

  return {
    busy,
    message: failed?.visit === at.visit ? failed : null,
    handOut,
    asHandedOut: (files) =>
      files.map((file) =>
        given.session === session && given.ids.has(file.id) ? { ...file, handedOut: true } : file,
      ),
  };
}
