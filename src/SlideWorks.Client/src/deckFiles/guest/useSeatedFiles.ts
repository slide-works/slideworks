import { useState } from 'react';
import type { AudienceFile, AudienceState } from '../../guest/audienceEvents';
import type { AudienceStatus } from '../../guest/useAudience';

const NO_FILES: AudienceFile[] = [];

// The room's files, once the phone has a seat (C10): null until the hub has answered its join, since Get would be refused
// before that, and kept through a later reconnect. The state leaves `files` off when the room has none.
export function useSeatedFiles(
  files: AudienceState['files'],
  status: AudienceStatus,
): AudienceFile[] | null {
  const [seated, setSeated] = useState(false);
  if (!seated && status === 'live') setSeated(true);
  return seated ? (files ?? NO_FILES) : null;
}
