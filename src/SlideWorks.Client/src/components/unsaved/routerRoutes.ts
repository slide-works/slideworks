import { createElement, type ReactNode } from 'react';
import type { RouteObject } from 'react-router-dom';
import { PageError } from './PageError';

// The data router's one route: `element` keeps its own route table (useRoutes). A data router is what useLeaveGuard
// needs. The app and the component tests build their routers from this.
export function routerRoutes(element: ReactNode): RouteObject[] {
  return [{ path: '*', element, errorElement: createElement(PageError) }];
}
