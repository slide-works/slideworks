import { beforeMount } from '@playwright/experimental-ct-react/hooks';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { routerRoutes } from '../src/components/unsaved/routerRoutes';
import { AppLanguageProvider } from '../src/i18n/AppLanguage';
import '../src/index.css';

type HooksConfig = {
  route?: string;
  // Any catalogue code, or x-pseudo (C4). The app reads it as /{lang}/ would.
  lang?: string;
};

beforeMount<HooksConfig>(async ({ App, hooksConfig }) => {
  const router = createMemoryRouter(
    routerRoutes(
      <AppLanguageProvider segment={hooksConfig?.lang ?? 'en'}>
        <App />
      </AppLanguageProvider>,
    ),
    { initialEntries: [hooksConfig?.route ?? '/'] },
  );
  // The router catches what a component throws while drawing, so it is handed back to the page: specs that listen for
  // `pageerror` must still see it.
  return <RouterProvider router={router} onError={(error) => window.reportError(error)} />;
});
