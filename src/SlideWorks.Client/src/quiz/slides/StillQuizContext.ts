import { createContext, type ReactNode } from 'react';

// What a still picture of a quiz draws in place of its start screen, on the light surface; null, the default, keeps the
// start screen. A page that has something else to show of a quiz, such as a printed leaderboard, provides it around
// SlideRenderer.
export const StillQuizContext = createContext<ReactNode>(null);
