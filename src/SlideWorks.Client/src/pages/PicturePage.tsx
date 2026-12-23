import { createElement, type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import sizes from '@contracts/picture-sizes.json' with { type: 'json' };
import type { LookView } from '../api/types';
import { drawingsSettled } from '../drawings/settled';
import { fontsSettled } from '../look/fontsSettled';
import { imagesLoaded, nextFrame } from '../look/imagesLoaded';
import { lookStyle } from '../look/lookStyle';
import { createChecker } from '../pictures/check';
import { misfit } from '../pictures/fits';
import { KINDS, type LoadedKind } from '../pictures/kinds';
import { PICTURE_KIND_NAMES, type PictureKindName, type PictureTone } from '../pictures/types';
import '../slides/chrome/chrome.css';
import '../slides/chrome/surface.css';

const TOKEN_HEADER = 'X-Render-Token';
const TOKEN_MISSING = 'Render token missing';
const SLOTS = Object.keys(sizes) as (keyof typeof sizes)[];
const FILE_KEYS = ['kind', 'slot', 'surface', 'data', 'look'];

type Prepared = {
  kind: LoadedKind;
  data: unknown;
  width: number;
  height: number;
  tone: PictureTone;
  look: LookView;
  imageUrls: Map<string, string>;
};
type Images = Map<string, string>;
type State =
  | { phase: 'waiting' }
  | { phase: 'failed'; error: string }
  | { phase: 'drawing'; prepared: Prepared }
  | { phase: 'done'; prepared: Prepared; error?: string };

async function errorOf(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : `Request failed (${response.status})`;
}

// The names the data gives to a field called image, at any depth.
function imageNamesIn(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((entry) => imageNamesIn(entry, found));
  else if (typeof value === 'object' && value !== null)
    for (const [key, entry] of Object.entries(value))
      if (key === 'image' && typeof entry === 'string') found.add(entry);
      else imageNamesIn(entry, found);
  return found;
}

// Resolves when the browser can decode the file, false when it cannot.
const decodes = (url: string) => {
  const image = new Image();
  image.src = url;
  return image.decode().then(
    () => true,
    () => false,
  );
};

const failed = (lines: string[]): State => ({ phase: 'failed', error: lines.join('\n') });

// Reads the agent's file and the images beside it; says what is wrong with them, or what to draw. Makes no request.
async function prepare(file: File, images: Images): Promise<State> {
  let written: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(await file.text());
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
    written = parsed as Record<string, unknown>;
  } catch {
    return failed(['The picture file is not JSON']);
  }
  const problems: string[] = [];
  for (const key of Object.keys(written))
    if (!FILE_KEYS.includes(key)) problems.push(`${key}: unknown field`);
  const kindName = written.kind;
  if (typeof kindName !== 'string' || !(PICTURE_KIND_NAMES as readonly string[]).includes(kindName))
    problems.push(`kind: no picture called "${String(kindName).slice(0, 30)}"`);
  const slot = written.slot;
  if (typeof slot !== 'string' || !(SLOTS as string[]).includes(slot))
    problems.push(`slot: use one of ${SLOTS.join(', ')}`);
  const surface = written.surface ?? 'light';
  if (surface !== 'light' && surface !== 'dark') problems.push('surface: use "light" or "dark"');
  if (!('data' in written)) problems.push('data: required');
  if (written.look === undefined) problems.push('look: required');
  if (problems.length > 0) return failed(problems);

  const { kind } = await KINDS[kindName as PictureKindName]();
  const checker = createChecker();
  kind.check(written.data, checker);
  if (!checker.ok()) return failed([...checker.errors]);

  const missing = [...imageNamesIn(written.data)].filter((name) => !images.has(name));
  if (missing.length > 0) return failed(missing.map((name) => `images: "${name}" was not given`));
  const unreadable: string[] = [];
  for (const name of imageNamesIn(written.data))
    if (!(await decodes(images.get(name)!))) unreadable.push(`images: "${name}" can't be read`);
  if (unreadable.length > 0) return failed(unreadable);

  const { width, height } = sizes[slot as keyof typeof sizes];
  return {
    phase: 'drawing',
    prepared: {
      kind,
      data: written.data,
      width,
      height,
      tone: surface as PictureTone,
      look: written.look as LookView,
      imageUrls: images,
    },
  };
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
        <Drawing prepared={state.prepared} onDone={onDone} />
      )}
    </div>
  );
}
