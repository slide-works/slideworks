import { usePresenterTablet } from '../presentation/presenter/presenterLayout';

// Component tests only: what usePresenterTablet says. A file of its own, as PhoneProbe is.
export function PresenterTabletProbe() {
  return <output aria-label="Tablet">{String(usePresenterTablet())}</output>;
}
