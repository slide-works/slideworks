// The picture every image slot of a sample slide draws: a small drawing held in the bundle, so no
// sample asks the server or anyone else for one.
const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="750" viewBox="0 0 1200 750">
<rect width="1200" height="750" fill="#e8ecf4"/>
<circle cx="930" cy="180" r="90" fill="#f6b84b"/>
<path d="M0 640 330 290l230 240 170-160 470 380H0z" fill="#8b9ccb"/>
<path d="M0 690 260 500l250 160 250-120 440 210H0z" fill="#4a5a8a"/>
</svg>`;

export const SAMPLE_PICTURE = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(DRAWING)}`;
