// The preview page's data (contracts/screens/page-preview.json), as the server sends it.
export type PreviewState = 'empty' | 'drawing' | 'done' | 'stopped';

export type PreviewSlideState = 'waiting' | 'drawing' | 'drawn' | 'refused' | 'failed';

export interface PreviewSlide {
  number: number;
  name: string;
  state: PreviewSlideState;
  notes: string | null;
  error: string | null;
  warnings: string[];
  // A path that changes with each drawing.
  picture: string | null;
}

export interface PreviewView {
  id: string;
  pageName: string;
  // Null for a page never saved.
  pageId: string | null;
  // Null only until a first run.
  template: string | null;
  state: PreviewState;
  // The server's words, such as "tomorrow at 14:20".
  deleted: string;
  slides: PreviewSlide[];
}

export interface PreviewSetting {
  serverPreviews: boolean;
}
