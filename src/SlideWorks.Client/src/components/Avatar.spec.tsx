import { test, expect } from '@playwright/experimental-ct-react';
import { Avatar } from './Avatar';

test('avatar shows the picture and not the initials when there is a picture', async ({
  mount,
  page,
}) => {
  await page.route('**/api/people/x/photo/y', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>',
    }),
  );
  await mount(
    <Avatar avatar={{ initials: 'SR', colour: 'teal', pictureUrl: '/api/people/x/photo/y' }} />,
  );

  await expect(page.getByTestId('avatar-picture')).toHaveAttribute('src', '/api/people/x/photo/y');
  await expect(page.getByTestId('avatar-initials')).toHaveCount(0);
});

test('avatar shows the initials on the colour and no picture when there is none', async ({
  mount,
  page,
}) => {
  await mount(<Avatar avatar={{ initials: 'SR', colour: 'teal', pictureUrl: null }} />);

  await expect(page.getByTestId('avatar-initials')).toHaveText('SR');
  await expect(page.getByTestId('avatar')).toHaveAttribute('data-colour', 'teal');
  await expect(page.getByTestId('avatar')).toHaveCSS('background-color', 'rgb(211, 238, 240)');
  await expect(page.getByTestId('avatar-picture')).toHaveCount(0);
});

test('avatar shows the initials when the picture does not load, and tries a new address', async ({
  mount,
  page,
}) => {
  await page.route('**/photo/broken', (route) => route.fulfill({ status: 404 }));
  await page.route('**/photo/good', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>',
    }),
  );
  const at = (pictureUrl: string) => (
    <Avatar avatar={{ initials: 'SR', colour: 'teal', pictureUrl }} />
  );
  const component = await mount(at('/photo/broken'));

  await expect(page.getByTestId('avatar-initials')).toHaveText('SR');
  await expect(page.getByTestId('avatar-picture')).toHaveCount(0);
  await expect(page.getByTestId('avatar')).toHaveCSS('background-color', 'rgb(211, 238, 240)');

  await component.update(at('/photo/good'));

  await expect(page.getByTestId('avatar-picture')).toHaveAttribute('src', '/photo/good');
  await expect(page.getByTestId('avatar-initials')).toHaveCount(0);
});
