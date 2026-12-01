import { Redirect } from 'expo-router';
import { links } from '../../src/links';

// The Talks screen is gone (D2): an old link lands on Home.
export default function Talks() {
  return <Redirect href={links.home()} />;
}
