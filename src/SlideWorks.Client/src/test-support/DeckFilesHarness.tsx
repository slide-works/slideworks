import { useEffect, useState } from 'react';
import { Link, Route, Routes, useNavigate } from 'react-router-dom';
import { DeckPage } from '../pages/DeckPage';

// Component tests only: the deck page, with a link away from it. With holdAt, an upload stops at that percentage until
// the window event "harness:release", then is sent. The stub answers at the network, which can't hold an upload part
// way: fetch and XMLHttpRequest give no progress for a request Playwright answers. The event "harness:back" is the
// browser's Back, which a modal window leaves no button to stand in for and the memory router doesn't hear.
export function DeckFilesHarness({ holdAt }: { holdAt?: number }) {
  const navigate = useNavigate();
  useEffect(() => {
    const back = () => void navigate(-1);
    window.addEventListener('harness:back', back);
    return () => window.removeEventListener('harness:back', back);
  }, [navigate]);
  useState(() => {
    if (holdAt !== undefined) holdUploads(holdAt);
  });
  return (
    <>
      <Link to="/decks">All decks</Link>
      <Routes>
        <Route path="/decks" element={<p>Decks list</p>} />
        <Route path="/decks/:id" element={<DeckPage />} />
      </Routes>
    </>
  );
}

// Holds every file POSTed to a deck's files, each until the next release. The page is the test's own, so nothing is
// put back.
function holdUploads(percent: number) {
  const { open, send, abort } = XMLHttpRequest.prototype;
  const uploads = new WeakSet<XMLHttpRequest>();
  const held = new Map<XMLHttpRequest, Document | XMLHttpRequestBodyInit | null | undefined>();
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    if (args[0] === 'POST' && /\/api\/decks\/[^/]+\/files/.test(String(args[1]))) uploads.add(this);
    Reflect.apply(open, this, args);
  };
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body) {
    if (!uploads.has(this)) return send.call(this, body);
    held.set(this, body);
    // After the caller has set its handlers, which it does before send.
    this.upload.onprogress?.call(
      this,
      new ProgressEvent('progress', { lengthComputable: true, loaded: percent, total: 100 }),
    );
  };
  XMLHttpRequest.prototype.abort = function (this: XMLHttpRequest) {
    // An opened request that was never sent says nothing when aborted.
    if (!held.delete(this)) return abort.call(this);
    this.onabort?.call(this, new ProgressEvent('abort'));
  };
  window.addEventListener('harness:release', () => {
    const [next] = held;
    if (!next) return;
    held.delete(next[0]);
    send.call(next[0], next[1]);
  });
}
