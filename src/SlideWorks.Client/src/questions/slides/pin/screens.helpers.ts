// The design's sample pictures and pins, for the pin slide's screenshots.
import type { PinDot } from './heat';

const svg = (width: number, height: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif">${body}</svg>`;

// The design's sign-up page.
export const SIGN_UP = svg(
  1000,
  560,
  '<rect width="1000" height="560" rx="10" fill="#fff"/><rect width="1000" height="58" rx="10" fill="#eef1f6"/><circle cx="34" cy="29" r="11" fill="#5b6474"/><rect x="58" y="20" width="120" height="18" rx="5" fill="#5b6474"/><g font-size="19" fill="#374151"><text x="300" y="112" font-size="31" font-weight="800" fill="#111827">Create your account</text><text x="300" y="156">Work email</text><rect x="300" y="166" width="400" height="42" rx="7" fill="#fff" stroke="#aab4c4" stroke-width="2"/><text x="316" y="194" fill="#5b6474">sam@shop.example</text><text x="300" y="238">Company code</text><rect x="300" y="248" width="400" height="42" rx="7" fill="#fff" stroke="#aab4c4" stroke-width="2"/><text x="300" y="322">Password</text><rect x="300" y="334" width="400" height="42" rx="7" fill="#fff" stroke="#aab4c4" stroke-width="2"/><text x="300" y="400" font-size="16" fill="#5b6474">12 characters, a symbol and no repeats</text><rect x="300" y="430" width="400" height="50" rx="8" fill="#374151"/><text x="500" y="462" text-anchor="middle" fill="#fff" font-weight="700">Sign up</text><text x="500" y="518" text-anchor="middle" fill="#5b6474">Already have an account? Sign in</text></g>',
);

// A phone's screenshot.
export const PHONE = svg(
  750,
  1334,
  '<rect width="750" height="1334" fill="#fff"/><rect width="750" height="150" fill="#eef1f6"/><g fill="#5b6474"><rect x="60" y="240" width="420" height="44" rx="8"/><rect x="60" y="420" width="630" height="90" rx="8"/><rect x="60" y="560" width="630" height="90" rx="8"/><rect x="60" y="1150" width="630" height="100" rx="12"/></g>',
);

// A dark screen with a little on it.
export const DARK = svg(
  1680,
  1050,
  '<rect width="1680" height="1050" fill="#0b0d10"/><g fill="#2a2f38"><rect x="80" y="80" width="520" height="890" rx="16"/><rect x="660" y="80" width="940" height="420" rx="16"/><rect x="660" y="550" width="940" height="420" rx="16"/></g>',
);

// 38 pins, in two crowds and a few strays, as the server groups them.
export const PINS: PinDot[] = [
  [690, 350, 1],
  [410, 410, 1],
  [430, 410, 1],
  [450, 410, 1],
  [310, 430, 1],
  [450, 430, 2],
  [370, 450, 1],
  [490, 450, 1],
  [350, 470, 1],
  [390, 470, 1],
  [430, 470, 1],
  [450, 470, 1],
  [550, 470, 1],
  [490, 590, 1],
  [610, 590, 1],
  [550, 610, 1],
  [490, 630, 1],
  [530, 630, 2],
  [550, 630, 3],
  [590, 630, 2],
  [550, 650, 1],
  [590, 650, 4],
  [610, 650, 1],
  [630, 650, 1],
  [230, 670, 1],
  [490, 670, 1],
  [590, 670, 1],
  [550, 690, 1],
  [710, 850, 1],
  [590, 890, 1],
];
