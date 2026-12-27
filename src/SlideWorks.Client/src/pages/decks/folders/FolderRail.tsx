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

// The folders: beside the list from 68rem up (`min-[68rem]:`), above it below that. Draws nothing yet. The page only places it, so it
// sets its own width beside the list (13rem fits).
export const FolderRail: FunctionComponent<FolderRailProps> = () => null;
