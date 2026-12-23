import type { PictureKind } from '../types';
import { StubPicture } from './StubPicture';

// A stub until this kind's task draws it: the data is not checked and the kind's name is drawn in a grey box.
export const kind: PictureKind<unknown> = {
  name: 'small-multiples',
  check: (data) => data,
  Draw: (props) => <StubPicture name="small-multiples" {...props} />,
};
