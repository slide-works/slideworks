import { useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ApiError, api } from '../../api/client';
import type { ProfileIdentity, ProfileView } from '../../api/profile';
import { Avatar } from '../../components/Avatar';
import { announceProfileSaved } from '../../components/UserMenu';

function colourName(key: string): string {
  return key.charAt(0).toUpperCase() + key.slice(1);
}

function pictureLine({ hasPhoto, avatar }: ProfileIdentity): string {
  if (hasPhoto)
    return 'Showing your uploaded photo. Remove it to use your Google picture or initials.';
  if (avatar.pictureUrl !== null)
    return 'Showing your Google picture. Upload a photo to replace it.';
  return 'Showing your initials. Upload a photo to show it instead.';
}

// The Identity panel's name and colour (D28): both wait for Save (PUT /api/me/profile); Cancel puts back the saved
// values. The swatches preview the person's own initials. An error from the server sits under the name. children is the
// picture column; the footer says which picture shows.
export function NameColourForm({
  identity: saved,
  onSaved,
  children,
}: {
  identity: ProfileIdentity;
  onSaved: (identity: ProfileIdentity) => void;
  children: ReactNode;
}) {
  const savedColour = saved.colour ?? saved.avatar.colour;
  const [name, setName] = useState(saved.name);
  const [colour, setColour] = useState(savedColour);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const changed = name !== saved.name || colour !== savedColour;

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const profile = await api.put<ProfileView>('/api/me/profile', { name, colour });
      onSaved(profile.identity);
      setName(profile.identity.name);
      setColour(profile.identity.colour ?? profile.identity.avatar.colour);
      announceProfileSaved(profile.identity.name, profile.identity.avatar);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Can't reach SlideWorks");
    } finally {
      setSaving(false);
      // Save is disabled again after a save and the failed field is the name: either way focus goes back to it.
      nameRef.current?.focus();
    }
  }

  function cancel() {
    setName(saved.name);
    setColour(savedColour);
    setError(null);
    nameRef.current?.focus();
  }

  return (
    <form data-testid="profile-identity" onSubmit={save} className="grid grid-cols-1">
      <div className="grid grid-cols-1 items-start gap-5 p-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
        {children}
        <div className="grid grid-cols-1 gap-4">
          <div className="grid grid-cols-1 gap-1">
            <label htmlFor="profile-name-input" className="text-meta font-medium text-ink">
              Display name
            </label>
            <input
              id="profile-name-input"
              ref={nameRef}
              data-testid="profile-name-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={error !== null}
              aria-describedby={
                error === null ? 'profile-name-hint' : 'profile-name-hint profile-name-error'
              }
              autoComplete="name"
              className="field w-full"
            />
            {error !== null && (
              <p
                id="profile-name-error"
                role="alert"
                data-testid="profile-name-error"
                className="text-meta text-bad"
              >
                {error}
              </p>
            )}
            <p id="profile-name-hint" className="text-xs text-ink-muted">
              Up to 60 characters.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-1">
            <span className="text-meta font-medium text-ink">Email</span>
            <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-panel border border-edge bg-panel-2 px-3 py-2 text-meta">
              <span data-testid="profile-email" className="min-w-0 text-ink wrap-anywhere">
                {saved.email}
              </span>
              <span className="text-xs text-ink-muted">Your sign-in account</span>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-1">
            <span id="profile-colour-label" className="text-meta font-medium text-ink">
              Avatar colour
            </span>
            <div
              role="radiogroup"
              aria-labelledby="profile-colour-label"
              aria-describedby="profile-colour-hint"
              className="flex flex-wrap gap-2 max-sm:grid max-sm:w-fit max-sm:grid-cols-4"
            >
              {saved.colours.map((key) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={colour === key}
                  aria-label={colourName(key)}
                  title={colourName(key)}
                  data-testid={`profile-colour-${key}`}
                  onClick={() => setColour(key)}
                  className={`tap rounded-full p-0.5 ${colour === key ? 'ring-2 ring-accent' : 'ring-1 ring-edge'}`}
                >
                  <Avatar
                    avatar={{ initials: saved.avatar.initials, colour: key, pictureUrl: null }}
                    testId={`profile-swatch-${key}`}
                  />
                </button>
              ))}
            </div>
            <p id="profile-colour-hint" className="text-xs text-ink-muted">
              Used for your initials when there’s no picture.
            </p>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-edge bg-panel-2/60 px-4 py-3">
        <p
          data-testid="profile-photo-source"
          className="min-w-0 grow basis-48 text-xs text-ink-muted"
        >
          {pictureLine(saved)}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="submit"
            data-testid="profile-save"
            disabled={!changed || saving}
            className="btn-primary"
          >
            Save
          </button>
          <button
            type="button"
            data-testid="profile-cancel"
            disabled={!changed || saving}
            onClick={cancel}
            className="btn-ghost"
          >
            Cancel
          </button>
        </div>
      </div>
    </form>
  );
}
