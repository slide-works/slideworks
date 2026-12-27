// The signed-in app's sections, as the top bar and the phone's menu list them.
export const SECTIONS = [
  { to: '/decks', label: 'Decks' },
  { to: '/templates', label: 'Templates' },
  { to: '/playbooks', label: 'Playbooks' },
];

// The name of the section a path is in: what the phone's top bar says and what both menus mark. Empty when a page is
// in none.
export function sectionName(pathname: string): string {
  const [, first] = pathname.split('/');
  if (first === 'admin') return 'Admin';
  if (first === 'profile') return 'Profile';
  if (first === 'pb' || first === 'previews') return 'Playbooks';
  return SECTIONS.find((section) => section.to === `/${first}`)?.label ?? '';
}
