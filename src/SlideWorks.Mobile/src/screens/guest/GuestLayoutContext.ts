import type { GuestPageLayout } from '@slideworks/core/liveSpeech/guestBridge';
import { createContext, useContext } from 'react';

// What the guest page says it is showing (C7): the last guestLayout it sent, 'one' until it sends one (an older page
// never does) and again after the page reloads.
export const GuestLayoutContext = createContext<GuestPageLayout>('one');

export const useGuestPageLayout = (): GuestPageLayout => useContext(GuestLayoutContext);
