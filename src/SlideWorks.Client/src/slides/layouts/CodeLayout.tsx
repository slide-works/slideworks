import { SlideHeading } from '../blocks/SlideHeading';
import { emphasisFor } from '../emphasis';
import type { LayoutProps } from '../slots';

// TODO: draw the code window: coloured code, before and after, and lit lines.
// Until then the headline and each panel's text, as plain text.
export function CodeLayout({ slots }: LayoutProps<'code'>) {
  const { kicker, headline, code, after } = slots;
  return (
    <div data-testid="layout-code" className="sw-layout">
      <SlideHeading
        layout="code"
        kicker={kicker}
        headline={headline}
        emphasis={emphasisFor(slots, 'headline')}
      />
      <div className="sw-body">
        <pre data-testid="code-text">{code.text}</pre>
        {after !== undefined ? <pre data-testid="code-after-text">{after.text}</pre> : null}
      </div>
    </div>
  );
}
