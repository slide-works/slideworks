import { useEffect, useId, useRef, useState } from 'react';
import type { PairingView } from '@slideworks/core/liveSpeech/pairing';
import { DEVICE_SESSIONS_PATH } from '@slideworks/core/deviceSessions';
import { api } from '../api/client';
import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import { ModalDialog } from '../components/sharing/ModalDialog';
import { useCopyText } from '../components/useCopyText';
import type { PresentationConnection } from './types';
import { QrCode } from './QrCode';

type Props = {
  remoteUrl: string;
  open: boolean;
  onClose(): void;
  // The presenter window passes the connected phones: then the dialog shows a chip per phone and closes itself when
  // the first one connects. The deck page passes none.
  phones?: PresentationConnection[];
};

type Code =
  | { kind: 'none' }
  | { kind: 'minting' }
  | { kind: 'shown'; pairUrl: string }
  | { kind: 'expired' }
  | { kind: 'failed' };

// "Use your phone as a remote": sign in on the phone first; a code (QR) is minted only when the presenter asks for one
// (L6, D39), and the link a phone opens (P3's remoteUrl) stays at the end.
export function PhoneConnectDialog({ open, ...rest }: Props) {
  if (!open) return null;
  return <OpenPhoneConnectDialog {...rest} />;
}

function OpenPhoneConnectDialog({ remoteUrl, onClose, phones }: Omit<Props, 'open'>) {
  const titleId = useId();
  const descriptionId = useId();
  const urlRef = useRef<HTMLElement>(null);
  const { state, copy } = useCopyText(urlRef);
  const count = phones?.length ?? 0;
  const countAtOpen = useRef(count);
  const [code, setCode] = useState<Code>({ kind: 'none' });
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const host = new URL(remoteUrl).host;

  const showCode = () => {
    window.clearTimeout(timer.current);
    setCode({ kind: 'minting' });
    api.post<PairingView>(`${DEVICE_SESSIONS_PATH}/pairings`, {}).then(
      (pairing) => {
        setCode({ kind: 'shown', pairUrl: pairing.pairUrl });
        timer.current = window.setTimeout(
          () => setCode({ kind: 'expired' }),
          pairing.expiresInSeconds * 1000,
        );
      },
      () => setCode({ kind: 'failed' }),
    );
  };

  // A phone that connects while the dialog is open closes it; phones already connected when it opened do not.
  useEffect(() => {
    if (phones && countAtOpen.current === 0 && count > 0) onClose();
    countAtOpen.current = count;
  }, [phones, count, onClose]);

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={descriptionId}
      testId="phone-connect"
      widthClassName="max-w-[560px]"
      onClose={onClose}
    >
      <div className="grid grid-cols-1 gap-3 px-[18px] pt-4 pb-3">
        <h2 id={titleId} className="text-base font-semibold text-ink">
          Control this talk from your phone
        </h2>
        <p
          id={descriptionId}
          data-testid={CAPTIONS_TEST_IDS.phoneSignInStep}
          className="text-meta text-ink-muted"
        >
          On your phone, sign in to SlideWorks with the app or at {host}/remote. This talk shows
          under Presenting now.
        </p>
        <div className="flex flex-wrap items-start gap-4">
          {code.kind === 'shown' ? (
            <div className="grid justify-items-center gap-1">
              {/* Holds the code and its link and nothing else: the element's text is the link. */}
              <div data-testid={CAPTIONS_TEST_IDS.phoneQr} className="grid justify-items-center">
                <QrCode text={code.pairUrl} label="QR code that signs the SlideWorks app in" />
                <span className="sr-only">{code.pairUrl}</span>
              </div>
              <p className="text-meta text-ink">Scan with the SlideWorks app</p>
            </div>
          ) : null}
          <div className="min-w-0 flex-1 basis-56 grid gap-2">
            {code.kind === 'shown' ? null : (
              <p className="text-meta text-ink-muted">
                {code.kind === 'expired'
                  ? 'That code has expired.'
                  : code.kind === 'failed'
                    ? "Couldn't make a code. Try again."
                    : 'Signing in with the app? Show a code and scan it from the app.'}
              </p>
            )}
            <button
              type="button"
              data-testid={CAPTIONS_TEST_IDS.phoneShowCode}
              className="btn-ghost justify-self-start"
              disabled={code.kind === 'minting'}
              onClick={showCode}
            >
              {code.kind === 'none' || code.kind === 'minting' ? 'Show code' : 'Show a new code'}
            </button>
            <p className="text-meta text-ink-muted">
              Each code works once, for 2 minutes. Phones signed in this way are listed on your
              Profile, where you can sign them out.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* The link's own QR code: it holds the address beside it and nothing else. Never beside a sign-in code: the
              app's scanner could read the wrong one. */}
          {code.kind === 'shown' ? null : (
            <div data-testid="phone-connect-remote-qr" className="grid justify-items-center gap-1">
              <QrCode
                text={remoteUrl}
                label="QR code that opens the remote"
                sizeClassName="h-28 w-28"
              />
              <p className="text-meta text-ink">Scan with your phone's camera</p>
            </div>
          )}
          <div className="flex min-w-0 flex-1 basis-56 items-center gap-2">
            <span className="text-meta text-ink-muted">Or open</span>
            <code
              ref={urlRef}
              data-testid="phone-connect-url"
              className="min-w-0 flex-1 truncate rounded-panel bg-panel-2 px-2 py-1 text-meta text-ink select-all"
            >
              {remoteUrl}
            </code>
            <button
              type="button"
              data-testid="phone-connect-copy"
              className="btn-ghost"
              onClick={() => copy(remoteUrl)}
            >
              {state === 'copied' ? 'Copied' : state === 'failed' ? 'Select and copy' : 'Copy'}
            </button>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-[18px] pb-4">
        {phones?.map((phone) => (
          <span
            key={phone.clientId}
            data-testid="phone-connect-chip"
            className="inline-flex items-center gap-1.5 rounded-full bg-ok-soft px-2.5 py-1 text-xs font-semibold text-ok"
          >
            {phone.label} connected
          </span>
        ))}
        <button
          type="button"
          data-testid="phone-connect-close"
          className="btn-ghost ml-auto"
          onClick={onClose}
        >
          Close
        </button>
      </div>
    </ModalDialog>
  );
}
