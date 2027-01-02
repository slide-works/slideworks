// The words for who did something to a deck, shared by the activity list and a file's versions. atLabel, the when,
// comes worded from the server.
import type { ActorKind } from '../../api/types';

// "You", "Claude, for you" for the viewer's own agent, or the name.
export function whoDid({
  actor,
  actorKind,
  isMe,
}: {
  actor: string;
  actorKind: ActorKind;
  isMe: boolean;
}): string {
  if (!isMe) return actor;
  return actorKind === 'agent' ? `${actor}, for you` : 'You';
}
