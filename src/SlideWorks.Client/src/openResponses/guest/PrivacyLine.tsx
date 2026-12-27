import { useT } from '../../i18n/useT';

// Words and answers are shown, never with who sent them.
export function PrivacyLine({ presenter }: { presenter: string }) {
  const t = useT();
  return (
    <p data-testid="open-response-privacy" className="text-[11px] text-[#475569]">
      {t('Private: {presenter} can’t see who sent what', { presenter })}
    </p>
  );
}
