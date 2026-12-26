import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../../components/Avatar';
import type { ProfileIdentity, ProfileView } from '../../api/profile';
import { redirectToPending, redirectToSignIn } from '../../api/client';
import { announceProfileSaved } from '../../components/UserMenu';

const UNREACHABLE = "Can't reach SlideWorks";
const MAX_BYTES = 5 * 1024 * 1024;
// The same sentence the server's 413 carries.
const TOO_LARGE = `A photo may be at most ${MAX_BYTES / (1024 * 1024)} MB`;

// The photo part of the Identity panel (D28): upload and remove are their own calls (POST and DELETE /api/me/photo) and
// take effect at once, never waiting for the panel's Save. A refusal shows under the buttons in the server's words. The raw bytes go as the body, with the file's type as Content-Type.
export function PhotoControl({
  identity,
  onChange,
}: {
  identity: ProfileIdentity;
  onChange: (identity: ProfileIdentity) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const [refocus, setRefocus] = useState(0);
  // Focus returns to the choose button once the buttons are enabled again, since a disabled button cannot take focus.
  useEffect(() => {
    if (refocus > 0 && !busy) choose.current?.focus();
  }, [refocus, busy]);

  const apply = async (send: () => Promise<Response>) => {
    setBusy(true);
    setError(null);
    try {
      const response = await send();
      if (!response.ok) {
        const message = await refusal(response);
        if (response.status === 401) {
          redirectToSignIn(window.location);
        } else if (response.status === 403 && message === 'pending_approval') {
          redirectToPending(window.location);
        }
        setError(message);
        return false;
      }
      const profile = (await response.json()) as ProfileView;
      onChange(profile.identity);
      announceProfileSaved(profile.identity.name, profile.identity.avatar);
      return true;
    } catch {
      setError(UNREACHABLE);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file: File) => {
    if (file.size > MAX_BYTES) {
      setError(TOO_LARGE);
      return;
    }
    await apply(() =>
      fetch('/api/me/photo', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': file.type },
        body: file,
      }),
    );
    setRefocus((n) => n + 1);
  };

  const remove = async () => {
    if (
      await apply(() => fetch('/api/me/photo', { method: 'DELETE', credentials: 'same-origin' }))
    ) {
      setRefocus((n) => n + 1);
    }
  };

  return (
    <div className="grid justify-items-center gap-2 text-center">
      <Avatar avatar={identity.avatar} size="xl" testId="profile-photo-avatar" />
      <button
        ref={choose}
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className="btn-ghost"
      >
        {identity.hasPhoto ? 'Replace photo' : 'Upload photo'}
      </button>
      {identity.hasPhoto && (
        <button
          type="button"
          data-testid="profile-photo-remove"
          disabled={busy}
          onClick={remove}
          className="btn-off text-meta text-ink-muted underline hover:text-ink"
        >
          Remove photo
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        data-testid="profile-photo-input"
        aria-label="Choose a photo"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void upload(file);
        }}
      />
      {error !== null && (
        <p
          role="alert"
          data-testid="profile-photo-error"
          className="rounded-panel bg-bad-soft px-2 py-1 text-meta text-bad"
        >
          {error}
        </p>
      )}
    </div>
  );
}

async function refusal(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === 'string') return body.error;
  } catch {
    // not JSON: fall through to the generic sentence
  }
  return `Request failed (${response.status})`;
}
