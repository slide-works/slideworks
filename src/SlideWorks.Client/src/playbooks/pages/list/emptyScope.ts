import type { PageScope } from '../types';

// What the list and the picker say when a filter has nothing in it. The server's `public` leaves out the person's own
// pages and those shared with them, so it can be empty while public pages of theirs exist.
export const NONE_IN: Record<PageScope, string> = {
  all: 'No pages yet.',
  yours: 'You have no pages yet.',
  public: 'No public pages here. Public leaves out your pages and those shared with you.',
};
