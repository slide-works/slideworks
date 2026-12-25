import { Route, Routes } from 'react-router-dom';
import { PreviewPage } from '../PreviewPage';

// Component tests only: the preview on its route (the spec's hooksConfig route names it), in the Shell's <main>.
export function PreviewPageHarness() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <Routes>
        <Route path="/previews/:id" element={<PreviewPage />} />
        <Route path="*" element={<p>elsewhere</p>} />
      </Routes>
    </main>
  );
}
