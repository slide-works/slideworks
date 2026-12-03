import type { ReactElement } from 'react';
import { AddOpenRouterModel } from './AddOpenRouterModel';
import { HostedModelActions } from './HostedModelActions';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminModelCard, AdminTranslationsPartProps } from './types';

const seconds = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(2)} s`);

function Stat(props: { label: string; testId: string; value: string }) {
  return (
    <div className="rounded-md bg-panel-2 px-2.5 py-1.5">
      <dt className="text-[11px] tracking-wide text-ink-muted uppercase">{props.label}</dt>
      <dd data-testid={props.testId} className="font-mono text-ink">
        {props.value}
      </dd>
    </div>
  );
}

function Card(props: AdminTranslationsPartProps & { card: AdminModelCard; isDefault: boolean }) {
  const { card, isDefault } = props;
  return (
    <article
      data-testid={IDS.modelCard}
      aria-label={card.displayName}
      className="panel grid content-start gap-3 px-4 py-3 text-meta"
    >
      <header className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="font-semibold text-ink">{card.displayName}</h3>
        {isDefault && <span className="text-ink-muted">Default</span>}
        <span className="font-mono text-ink-muted">{card.id}</span>
        <span
          data-testid={IDS.modelHealth}
          className={`ml-auto ${card.health === 'down' ? 'text-bad' : 'text-ink-muted'}`}
        >
          {card.healthLabel}
        </span>
      </header>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat
          label="p50 / p95 · 1 h"
          testId={IDS.modelLatency}
          value={`${seconds(card.p50Ms)} / ${seconds(card.p95Ms)}`}
        />
        <Stat label="Calls · 1 h" testId={IDS.modelCalls} value={String(card.calls)} />
        <Stat
          label="Capacity"
          testId={IDS.modelSlots}
          value={`Slots busy ${card.slotsBusy} of ${card.slots}`}
        />
      </dl>
      {isDefault && card.health === 'down' && (
        <p data-testid={IDS.modelDownNote} className="text-bad">
          It is the default: pairs without a working override are not translated until it is back.
        </p>
      )}
      <p data-testid={IDS.modelGlossary} className="text-ink-muted">
        {card.glossary ? 'Glossary and context sent' : 'Text only: no glossary or context'}
      </p>
      <p data-testid={IDS.modelEndpoint} className="font-mono text-ink-muted">
        {card.endpoint}
      </p>
      {card.licence !== null && (
        <p data-testid={IDS.modelLicence} className="text-ink-muted">
          {card.licence}
        </p>
      )}
      <HostedModelActions {...props} card={card} />
    </article>
  );
}

// The model cards (SW-943 C1): one per model, drawn from the view as sent. The header says where models come from and
// holds the add button (SW-1261 C10).
export const ModelCards: (props: AdminTranslationsPartProps) => ReactElement = (props) => (
  <section data-testid={IDS.modelCards} className="grid gap-2">
    <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-base font-semibold text-ink">Models</h2>
      <p className="text-meta text-ink-muted">
        Self-hosted models come from the server config. OpenRouter models are added here.
      </p>
      <div className="ml-auto">
        <AddOpenRouterModel {...props} />
      </div>
    </header>
    <div className="grid gap-3 md:grid-cols-2">
      {props.view.models.map((card) => (
        <Card
          key={card.id}
          {...props}
          card={card}
          isDefault={card.id === props.view.defaultModelId}
        />
      ))}
    </div>
  </section>
);
