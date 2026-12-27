import type { FunctionComponent } from 'react';
import type { DecksLibraryView } from '../../../api/types';
import type { Place } from '../arrange';

export type FolderRailProps = {
  library: DecksLibraryView;
  place: Place;
  searching: boolean;
  onPlace(place: Place): void;
  reload(): Promise<void>;
};

// The folders beside the list, above it on a phone. Draws nothing yet. The page puts it in a column from `md` up, so
// it sets its own width there.
export const FolderRail: FunctionComponent<FolderRailProps> = () => null;
