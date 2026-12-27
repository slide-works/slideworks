import type { QuizNameResult } from '../quizSession';
import { QUIZ_NAME_TEST_IDS as IDS } from './testIds';

export type QuizNameProps = {
  presenter: string;
  // The guest's name, or null while they have none: then the box is shown.
  name: string | null;
  // The guest asked to change their name: the box is shown.
  editing: boolean;
  // What is in the box, or null while nothing has been typed or filled in. Held outside, so it survives a new state and a
  // language change. Report a suggestion filled into the box too: it is taken if the quiz starts with it there.
  draft: string | null;
  // False while the connection is away: a name being saved waits, and is sent again.
  online: boolean;
  onDraft(draft: string): void;
  onSuggest(): Promise<string>;
  onSave(name: string): Promise<QuizNameResult>;
  onChange(): void;
  // Leaves the box, keeping the name.
  onBack(): void;
};

// TODO: the name box, "You're playing as" and their buttons replace this.
export function QuizName(props: QuizNameProps) {
  return <div data-testid={IDS.root} data-name={props.name ?? undefined} />;
}
