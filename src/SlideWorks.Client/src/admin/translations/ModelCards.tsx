import type { ReactElement } from 'react';
import { AddOpenRouterModel } from './AddOpenRouterModel';
import { HostedModelActions } from './HostedModelActions';
import { modelColour } from './modelColours';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminModelCard, AdminOpenRouterModel, AdminTranslationsPartProps } from './types';

const seconds = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(2)} s`);

function Stat(props: { label: string; testId: string; value: string }) {
  return (
    <div className="flex-1 rounded-md bg-panel-2 px-2.5 py-1.5">
      <dt className="text-[11px] tracking-wide text-ink-muted uppercase">{props.label}</dt>
      <dd
        data-testid={props.testId}
        className="font-mono text-base font-semibold whitespace-nowrap text-ink"
      >
        {props.value}
      </dd>
    </div>
  );
}

function requestSwitches(router: AdminOpenRouterModel): string | null {
  const parts = [
    router.denyDataCollection ? 'provider.data_collection = deny' : null,
    router.reasoningOff ? 'reasoning.enabled = false' : null,
  ].filter((part) => part !== null);
  return parts.length === 0 ? null : `Sent with ${parts.join(' · ')}`;
}

function OpenRouterNotes(props: { router: AdminOpenRouterModel }) {
  const { router } = props;
  const request = requestSwitches(router);
  return (
    <>
      <p data-testid={IDS.modelLeavesServer} className="text-warn">
        Live speech leaves this server: it goes to OpenRouter and the provider it picks.
      </p>
      {request !== null && (
        <p data-testid={IDS.modelRequest} className="break-words text-ink-muted">
          {request}
        </p>
      )}
      {router.healthHint !== null && (
        <p data-testid={IDS.modelHealthHint} className="text-bad">
          {router.healthHint}
        </p>
      )}
      <p data-testid={IDS.modelAdded} className="text-ink-muted">
        {router.addedBy === null
          ? `Added ${router.addedLabel}`
          : `Added ${router.addedLabel} by ${router.addedBy}`}
      </p>
    </>
  );
}

function Card(props: AdminTranslationsPartProps & { card: AdminModelCard; isDefault: boolean }) {
  const { card, isDefault } = props;
  const router = props.view.openRouterModels.find((m) => m.id === card.id);
  return (
    <article
      data-testid={IDS.modelCard}
      aria-label={card.displayName}
      className={`panel grid content-start gap-3 border-l-4 px-4 py-3 text-meta ${modelColour(props.view.models, card.id)?.edge} ${card.health === 'down' ? 'bg-bad-soft' : ''}`}
    >
      <header className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="font-semibold text-ink">{card.displayName}</h3>
        {router && (
          <span data-testid={IDS.modelOpenRouterChip} className="pill bg-ink text-white">
            OpenRouter
          </span>
        )}
        {isDefault && <span className="pill pill-accent">Default</span>}
        <span className="font-mono text-ink-muted">{card.id}</span>
        <span
          data-testid={IDS.modelHealth}
          className={`ml-auto ${card.health === 'down' ? 'text-bad' : 'text-ink-muted'}`}
        >
          {card.healthLabel}
        </span>
      </header>
      <dl className="flex flex-wrap gap-2">
        <Stat
          label="p50 / p95 · 1 h"
          testId={IDS.modelLatency}
          value={`${seconds(card.p50Ms)} / ${seconds(card.p95Ms)}`}
        />
        <Stat label="Calls · 1 h" testId={IDS.modelCalls} value={String(card.calls)} />
        {router && (
          <Stat label="Credit left" testId={IDS.modelCredit} value={router.creditLeft ?? '–'} />
        )}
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
      <p
        data-testid={IDS.modelEndpoint}
        className={`font-mono text-ink-muted${router ? ' break-all' : ''}`}
      >
        {router ? `OpenRouter · ${router.remoteModel}` : card.endpoint}
      </p>
      {router && <OpenRouterNotes router={router} />}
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
