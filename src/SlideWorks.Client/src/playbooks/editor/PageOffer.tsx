import { useNavigate } from 'react-router-dom';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';

// What the new page form starts from (C5).
export type PagePrefill = { name: string; shortName: string; purpose: string; text: string };

// Sends a person who only needs one reusable prompt to a new page, with what they have typed (D6).
export function PageOffer({ prefill }: { prefill: PagePrefill }) {
  const navigate = useNavigate();
  return (
    <div
      data-testid={PLAYBOOK_EDITOR_TEST_IDS.pageOffer}
      className="panel flex flex-wrap items-center justify-between gap-3 p-3"
    >
      <p className="text-meta text-ink-muted">
        <b className="text-ink">Only need one reusable prompt?</b> Make it a page. You can add it to
        any playbook later.
      </p>
      <button
        type="button"
        data-testid={PLAYBOOK_EDITOR_TEST_IDS.makePage}
        className="btn-ghost"
        onClick={() => void navigate('/playbooks/pages/new', { state: { prefill } })}
      >
        Make a page instead
      </button>
    </div>
  );
}
