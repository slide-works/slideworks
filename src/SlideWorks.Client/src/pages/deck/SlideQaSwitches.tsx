import { QA_SETTINGS_CARD_TEST_IDS as IDS } from '../../qa/testIds';
import { QaSlideSwitch } from '../../qa/presenter/QaSlideSwitch';
import { useChangeError } from '../../qa/presenter/useChangeError';
import { useQaControl } from '../../qa/presenter/useQaControl';

// The open slide's two Q&A switches (SW-9 Q9), for a person who can present the deck, under QaControlLive. Nothing until
// the settings are read. A change that fails goes back by itself and says why here. A slide not in the view's `slides`
// has both switches on.
export function SlideQaSwitches({ deckId, slide }: { deckId: string; slide: number }) {
  const { control, setSlide } = useQaControl(deckId);
  const { message, run } = useChangeError();
  if (control === null) return null;
  const { settings } = control;
  const switches = control.slides.find((entry) => entry.slide === slide) ?? {
    questions: true,
    reactions: true,
  };
  return (
    <div className="grid gap-2">
      <QaSlideSwitch
        label={`Slide ${slide}: questions`}
        on={switches.questions}
        reason={settings.questions === 'off' ? 'Questions are off for the deck' : null}
        onChange={(on) => void run(() => setSlide(slide, { questions: on }))}
        testId={IDS.slideQuestions}
        reasonTestId={IDS.slideQuestionsReason}
        labelClass="text-ink"
        reasonClass="text-ink-muted"
      />
      <QaSlideSwitch
        label={`Slide ${slide}: reactions`}
        on={switches.reactions}
        reason={settings.reactions ? null : 'Reactions are off for the deck'}
        onChange={(on) => void run(() => setSlide(slide, { reactions: on }))}
        testId={IDS.slideReactions}
        reasonTestId={IDS.slideReactionsReason}
        labelClass="text-ink"
        reasonClass="text-ink-muted"
      />
      {message !== null && (
        <p role="alert" data-testid={IDS.error} className="text-bad">
          {message}
        </p>
      )}
    </div>
  );
}
