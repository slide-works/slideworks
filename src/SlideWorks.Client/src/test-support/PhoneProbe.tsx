import { usePhone } from '../platform/usePhone';

// Component tests only: what usePhone says. A file of its own: a mounted component's module is bundled for the
// browser, so it can't import anything of the test runner's.
export function PhoneProbe() {
  return <output aria-label="Phone">{String(usePhone())}</output>;
}
