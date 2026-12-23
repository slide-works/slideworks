import type { Page } from 'playwright/test';

export type ShotName = 'stays' | 'details' | 'pay' | 'grid' | 'phone-details' | 'phone-pay';

// Spec-only support: an invented screenshot, drawn on a canvas in the page and handed back as a PNG for the file
// input. Harbour is a made-up stays app; nothing here is a real product. `grid` is a plain pattern of squares whose
// corners are easy to find, for tests of placement.
export async function shot(
  page: Page,
  name: ShotName,
  width: number,
  height: number,
  file = `${name}.png`,
): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const base64 = await page.evaluate(
    ([which, w, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d')!;
      // A phone screenshot is designed 390 wide, as a phone is; the others 1600.
      const u = which.startsWith('phone-') ? w / 390 : w / 1600;
      const sy = 1;
      const box = (x: number, y: number, bw: number, bh: number, fill: string, r = 0) => {
        g.fillStyle = fill;
        g.beginPath();
        g.roundRect(x * u, y * sy * u, bw * u, bh * u, r * u);
        g.fill();
      };
      const text = (t: string, x: number, y: number, size: number, fill: string, weight = 500) => {
        g.fillStyle = fill;
        g.font = `${weight} ${size * u}px sans-serif`;
        g.textBaseline = 'middle';
        g.fillText(t, x * u, y * sy * u);
      };
      const scene = (x: number, y: number, sw: number, sh: number, sky: string, hill: string) => {
        box(x, y, sw, sh, sky, 16);
        g.save();
        g.beginPath();
        g.roundRect(x * u, y * sy * u, sw * u, sh * u, 16 * u);
        g.clip();
        g.fillStyle = hill;
        g.beginPath();
        g.ellipse(
          (x + sw * 0.35) * u,
          (y * sy + sh) * u,
          sw * 0.6 * u,
          sh * 0.5 * u,
          0,
          Math.PI,
          0,
        );
        g.fill();
        g.fillStyle = '#fde9c4';
        g.beginPath();
        g.arc((x + sw * 0.7) * u, (y * sy + sh * 0.3) * u, sh * 0.12 * u, 0, 7);
        g.fill();
        g.restore();
      };
      box(0, 0, w / u, h / u, '#ffffff');
      if (which === 'stays') {
        text('harbour', 60, 60, 30, '#2f5bea', 800);
        box(480, 30, 640, 60, '#ffffff', 30);
        g.strokeStyle = '#dde2ea';
        g.lineWidth = 2 * u;
        g.stroke();
        text('Lisbon   12 to 15 Mar   2 guests', 520, 60, 20, '#44505f');
        box(1030, 38, 44, 44, '#2f5bea', 22);
        ['Total price', 'Free cancellation', 'Pool', 'Breakfast'].forEach((_chip, i) =>
          box(60 + i * 190, 130, 170, 44, i === 0 ? '#111827' : '#eef1f6', 22),
        );
        [
          ['#7cc4f2', '#24557a'],
          ['#f6a57a', '#5d3350'],
          ['#a7d8c9', '#2c5d50'],
        ].forEach(([sky, hill], i) => {
          scene(60 + i * 500, 220, 460, 300, sky!, hill!);
          text(
            ['Alfama loft', 'Sunset house', 'Garden studio'][i]!,
            60 + i * 500,
            560,
            24,
            '#111827',
            700,
          );
          text(['406 total', '508 total', '304 total'][i]!, 60 + i * 500, 600, 22, '#44505f');
          scene(60 + i * 500, 680, 460, 300, hill!, sky!);
        });
      } else if (which === 'details') {
        text('Your details', 60, 70, 40, '#111827', 700);
        [
          'First name',
          'Last name',
          'Email',
          'Confirm email',
          'Phone',
          'Country',
          'Address',
          'City',
        ].forEach((field, i) => {
          box(60, 130 + i * 110, 1480, 80, '#ffffff', 16);
          g.strokeStyle = '#cfd6e0';
          g.lineWidth = 2 * u;
          g.stroke();
          text(field, 90, 170 + i * 110, 28, '#7a8596');
        });
      } else if (which === 'pay') {
        text('Confirm and pay', 60, 70, 40, '#111827', 700);
        scene(60, 130, 1480, 520, '#7cc4f2', '#24557a');
        text('Alfama loft', 60, 720, 40, '#111827', 700);
        text('12 to 15 March, 2 guests', 60, 780, 28, '#44505f');
        text('3 nights', 60, 880, 30, '#44505f');
        text('Fees', 60, 940, 30, '#44505f');
        text('Total', 60, 1010, 34, '#111827', 700);
        box(60, 1100, 1480, 130, '#2f5bea', 36);
        text('Pay now', 700, 1165, 38, '#ffffff', 700);
      } else if (which === 'phone-details') {
        text('Your details', 20, 70, 24, '#111827', 700);
        [
          'First name',
          'Last name',
          'Email',
          'Confirm email',
          'Phone',
          'Country',
          'Address',
          'City',
        ].forEach((field, i) => {
          box(20, 110 + i * 64, 350, 50, '#ffffff', 12);
          g.strokeStyle = '#cfd6e0';
          g.lineWidth = 1.5 * u;
          g.stroke();
          text(field, 36, 135 + i * 64, 16, '#7a8596');
        });
      } else if (which === 'phone-pay') {
        text('Confirm and pay', 20, 70, 24, '#111827', 700);
        scene(20, 100, 350, 210, '#7cc4f2', '#24557a');
        text('Alfama loft', 20, 345, 22, '#111827', 700);
        text('12 to 15 March, 2 guests', 20, 375, 16, '#44505f');
        text('3 nights', 20, 430, 17, '#44505f');
        text('Fees', 20, 462, 17, '#44505f');
        text('Total', 20, 500, 19, '#111827', 700);
        box(20, 560, 350, 56, '#2f5bea', 16);
        text('Pay now', 150, 588, 19, '#ffffff', 700);
      } else {
        for (let i = 0; i < 8; i += 1)
          for (let j = 0; j < 5; j += 1)
            box(
              20 + i * 190,
              20 + j * 190,
              170,
              170,
              (i + j) % 2 === 0 ? '#2f5bea' : '#f6a57a',
              12,
            );
      }
      return canvas.toDataURL('image/png').split(',')[1]!;
    },
    [name, width, height] as const,
  );
  return { name: file, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}
