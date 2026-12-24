import { createElement, useState, type CSSProperties } from 'react';
import { lookStyle } from '../../look/lookStyle';
import type { PictureTone } from '../types';
import { kind, type MultiplesData } from './small-multiples';
import '../../slides/chrome/chrome.css';
import '../../slides/chrome/surface.css';

type Look = Parameters<typeof lookStyle>[0];

// A mounted small-multiples drawing whose surface a button changes from light to dark, to see it redraw (spec only).
export function SurfaceSwitch({ look, data }: { look: Look; data: unknown }) {
  const [tone, setTone] = useState<PictureTone>('light');
  return (
    <div style={lookStyle(look)}>
      <button type="button" data-testid="to-dark" onClick={() => setTone('dark')}>
        Dark
      </button>
      <div
        className="sw-frame"
        data-testid="picture"
        data-surface={tone}
        data-dark="false"
        style={
          {
            width: 1680,
            height: 580,
            padding: 0,
            background: 'var(--sw-card)',
            '--sw-top-bar': '0px',
          } as CSSProperties
        }
      >
        {createElement(kind.Draw, {
          data: data as MultiplesData,
          width: 1680,
          height: 580,
          tone,
          imageSrc: (name: string) => name,
        })}
      </div>
    </div>
  );
}
