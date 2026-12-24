import { PREVIEW_TEST_IDS } from './testIds';

// /previews/:id: a page preview, for the person who made it.
export function PreviewPage() {
  return (
    <div data-testid={PREVIEW_TEST_IDS.page} aria-busy="true">
      <p>Loading…</p>
    </div>
  );
}
