import { useCaptionFeed } from '../captions/captionFeed';
import { guestView } from './fixtures/guestStates';
import { useAudience } from '../guest/useAudience';

// The view is made once: useAudience restarts whenever it is given a new one.
const VIEW = guestView('live');

// Component tests only: joins as a guest and shows what useCaptionFeed makes of the captions the hub sends.
export function CaptionFeedProbe({ code }: { code: string }) {
  const audience = useAudience(code, VIEW);
  const feed = useCaptionFeed(audience.captions);
  return (
    <div>
      <p data-testid="probe-caption-state">{feed.state?.state ?? ''}</p>
      <p data-testid="probe-caption-partial">{feed.partial?.text ?? ''}</p>
      <ul data-testid="probe-caption-lines">
        {feed.lines.map((line) => (
          <li key={line.seq}>{line.text}</li>
        ))}
      </ul>
    </div>
  );
}
