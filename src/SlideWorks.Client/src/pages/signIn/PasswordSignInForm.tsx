import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, api } from '../../api/client';
import type { PasswordSignInView } from '../../api/types';
import { PASSWORD_SIGN_IN_TEST_IDS as IDS } from './testIds';

const TOO_MANY = 'Too many attempts. Wait a minute, then try again.';
const FAILED = 'Sign-in didn’t work. Try again.';

type Step =
  | { kind: 'closed' }
  | { kind: 'open'; error: string | null }
  | { kind: 'sending' }
  | { kind: 'signedIn' };

function messageOf(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) return error.detail ?? FAILED;
  if (error instanceof ApiError && error.status === 429) return TOO_MANY;
  return FAILED;
}

// The sign-in page's email and password form (SW-1147), shown only when the server offers password sign-in (the app-store
// review account). A quiet link reveals it. On success the server has set the session cookie and says where to go: the
// same local path Google sign-in would land on, so a full-page navigation follows it (returnTo may be a server page).
export function PasswordSignInForm({ returnTo }: { returnTo: string }) {
  const [step, setStep] = useState<Step>({ kind: 'closed' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const emailInput = useRef<HTMLInputElement>(null);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const error = step.kind === 'open' ? step.error : null;

  // Opening the form focuses the email field; a refusal focuses the message saying why.
  useEffect(() => {
    if (step.kind !== 'open') return;
    if (step.error === null) emailInput.current?.focus();
    else errorMessage.current?.focus();
  }, [step]);

  if (step.kind === 'closed') {
    return (
      <button
        type="button"
        data-testid={IDS.reveal}
        aria-expanded={false}
        className="tap justify-self-center text-meta text-ink-muted underline hover:text-ink"
        onClick={() => setStep({ kind: 'open', error: null })}
      >
        Sign in with email
      </button>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setStep({ kind: 'sending' });
    try {
      const view = await api.post<PasswordSignInView>('/api/signin/password', {
        email,
        password,
        returnTo,
      });
      setStep({ kind: 'signedIn' });
      window.location.assign(view.returnTo);
    } catch (failure) {
      setStep({ kind: 'open', error: messageOf(failure) });
    }
  };

  const busy = step.kind !== 'open';

  return (
    <form
      data-testid={IDS.form}
      className="grid grid-cols-1 gap-3 text-left"
      onSubmit={(event) => void submit(event)}
    >
      <div className="grid gap-1">
        <label htmlFor="signin-email" className="text-meta font-medium text-ink">
          Email
        </label>
        <input
          id="signin-email"
          ref={emailInput}
          data-testid={IDS.email}
          className="field"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      <div className="grid gap-1">
        <label htmlFor="signin-password" className="text-meta font-medium text-ink">
          Password
        </label>
        <input
          id="signin-password"
          data-testid={IDS.password}
          className="field"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      {error !== null && (
        <p
          ref={errorMessage}
          tabIndex={-1}
          role="alert"
          data-testid={IDS.error}
          className="rounded-panel border border-edge-strong bg-panel-2 px-3 py-2 text-meta text-ink"
        >
          {error}
        </p>
      )}
      <button
        type="submit"
        data-testid={IDS.submit}
        className="btn-ghost"
        disabled={busy}
        aria-busy={busy}
      >
        Sign in
      </button>
    </form>
  );
}
