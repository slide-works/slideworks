import {
  Component,
  createElement,
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useLocation } from 'react-router-dom';
import { drawingsSettled } from '../drawings/settled';
import type { LookView } from '../api/types';
import { fontsSettled } from '../look/fontsSettled';
import { imagesLoaded, nextFrame } from '../look/imagesLoaded';
import { lookStyle } from '../look/lookStyle';
import { misfit } from '../pictures/fits';
import { failed, prepare, type Images, type Prepared, type State } from '../pictures/prepare';
import '../slides/chrome/chrome.css';
import '../slides/chrome/surface.css';

const TOKEN_HEADER = 'X-Render-Token';
const TOKEN_MISSING = 'Render token missing';

const FONT_DEADLINE_MS = 10_000;

async function fontsReady(look: LookView) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, FONT_DEADLINE_MS);
  });
  await Promise.race([fontsSettled(look), gaveUp]);
  clearTimeout(timer);
}

async function errorOf(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : `Request failed (${response.status})`;
}

// A drawing that throws while it renders would take the whole page with it, and the agent would wait for a page that
// never settles. This ends it with the reason instead.
class DrawingBoundary extends Component<
  { onDone: (error: string) => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    this.props.onDone(`Rendering failed: ${error.message}`);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type DrawingProps = { prepared: Prepared; onDone: (error?: string) => void };

// The picture at the slot's exact size, on the palette's card colour in the deck's fonts. Done once its fonts, images
// and async drawings have settled and it has been measured.
function Drawing({ prepared, onDone }: DrawingProps) {
  const root = useRef<HTMLDivElement>(null);
  const { kind, data, width, height, tone, look, imageUrls } = prepared;

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let live = true;
    nextFrame()
      .then(() => fontsSettled(look))
      .then(() => imagesLoaded(element))
      .then(() => drawingsSettled(element))
      .then(() => misfit(element))
      .then(
        (problem) => live && onDone(problem),
        (error: Error) => live && onDone(error.message),
      );
    return () => {
      live = false;
    };
  }, [look, onDone]);

  // The look's tokens sit on a parent, so the dark surface's own tokens (surface.css) win on the picture itself.
  return (
    <div style={lookStyle(look)}>
      <div
        ref={root}
        className="sw-frame"
        data-testid="picture"
        data-surface={tone}
        data-dark="false"
        style={
          {
            width,
            height,
            padding: 0,
            background: 'var(--sw-card)',
            // A slide's accent strip is not part of a picture.
            '--sw-top-bar': '0px',
          } as CSSProperties
        }
      >
        {createElement(kind.Draw, {
          // The kind checked this data itself; only it knows its type.
          data: data as never,
          width,
          height,
          tone,
          imageSrc: (name: string) => imageUrls.get(name) ?? `missing:${encodeURIComponent(name)}`,
        })}
      </div>
    </div>
  );
}

// /render/picture#token=…&template=…&version=… (C6): an agent's picture file and the images beside it, chosen through
// the two file inputs, drawn at the slot's exact size for the agent to screenshot. Outside the sign-in gate. The only
// request is the render session, so the template's fonts can be read; the data and the images never leave the computer.
// The token comes only from the fragment and is removed from the address bar at once. data-settled="true" is set once
// the picture is drawn or has failed, and data-error says why.
export function PicturePage() {
  const hash = useLocation().hash;
  const [params] = useState(() => new URLSearchParams(hash.slice(1)));
  const token = params.get('token');
  const template = params.get('template') ?? '';
  const version = Number(params.get('version') ?? 0);
  const [images, setImages] = useState<Images>(() => new Map());
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<State>(() =>
    token ? { phase: 'waiting' } : failed([TOKEN_MISSING]),
  );
  const session = useRef<Promise<void> | null>(null);

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
    }
  }, []);

  useEffect(() => {
    if (!token || !file) return;
    let live = true;
    const openSession = () => {
      session.current ??= fetch(
        `/api/render/${encodeURIComponent(`draft:${template}@${version}`)}/session`,
        { method: 'POST', headers: { [TOKEN_HEADER]: token } },
      ).then(
        async (response) => {
          if (response.ok) return;
          session.current = null;
          throw new Error(await errorOf(response));
        },
        () => {
          session.current = null;
          throw new Error('Network error');
        },
      );
      return session.current;
    };
    prepare(file, images)
      .then(async (result) => {
        if (result.phase === 'failed') return result;
        await openSession();
        // The template's fonts are there before a kind draws, so what it measures at its first draw (a chart's labels)
        // is measured in them. A font that fails or is slow is given up on, so a dead one never hangs the page.
        if (result.phase === 'drawing') await fontsReady(result.prepared.look);
        return result;
      })
      .then(
        (result) => live && setState(result),
        (error: Error) => live && setState(failed([error.message])),
      );
    return () => {
      live = false;
    };
  }, [token, template, version, file, images]);

  const onDone = useCallback((error?: string) => {
    setState((current) =>
      current.phase === 'drawing' ? { phase: 'done', prepared: current.prepared, error } : current,
    );
  }, []);

  // A new choice of files starts over, unless there is no token to read them with.
  const startOver = () => {
    if (token) setState({ phase: 'waiting' });
  };

  const error = state.phase === 'failed' || state.phase === 'done' ? state.error : undefined;
  const settled = state.phase === 'failed' || state.phase === 'done';

  return (
    <div data-testid="picture-page" data-settled={settled ? 'true' : undefined} data-error={error}>
      <label className="block p-2">
        Images
        <input
          type="file"
          multiple
          data-testid="picture-images"
          onChange={(event) => {
            startOver();
            const chosen = Array.from(event.target.files ?? []);
            setImages(new Map(chosen.map((image) => [image.name, URL.createObjectURL(image)])));
          }}
        />
      </label>
      <label className="block p-2">
        Picture file
        <input
          type="file"
          accept=".json,application/json"
          data-testid="picture-file"
          onChange={(event) => {
            startOver();
            setFile(event.target.files?.[0] ?? null);
          }}
        />
      </label>
      {error !== undefined && (
        <p
          data-testid="picture-error"
          className="m-0 p-16 text-3xl"
          style={{ whiteSpace: 'pre-line' }}
        >
          {error}
        </p>
      )}
      {(state.phase === 'drawing' || state.phase === 'done') && (
        <DrawingBoundary key={state.prepared.id} onDone={onDone}>
          <Drawing prepared={state.prepared} onDone={onDone} />
        </DrawingBoundary>
      )}
    </div>
  );
}
