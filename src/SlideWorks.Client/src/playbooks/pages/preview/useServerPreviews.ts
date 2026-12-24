import { useEffect, useState } from 'react';
import { getPreviewSetting } from '../../../previews/api';

// Whether this server draws the previews. Null while the setting is loading, or when it can't be read.
export function useServerPreviews(): boolean | null {
  const [draws, setDraws] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    getPreviewSetting().then(
      (setting) => active && setDraws(setting.serverPreviews),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  return draws;
}
