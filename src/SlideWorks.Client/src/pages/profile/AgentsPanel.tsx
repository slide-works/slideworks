import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ApiError, api } from '../../api/client';
import type { ProfileAgent } from '../../api/profile';
import { LedgerHead } from '../decks/LedgerHead';
import { McpAddress } from '../decks/McpAddress';
import { PanelHeader } from './PanelHeader';

// The first whole character, so an emoji is never cut in half.
function firstCharacter(name: string): string {
  const [first] = new Intl.Segmenter().segment(name);
  return first?.segment ?? '';
}

const COLUMNS = [
  { label: 'Agent' },
  { label: 'Connected' },
  { label: 'Last used' },
  { label: 'Actions', hidden: true },
];

// The Connected agents panel (D18, D27): one row per live agent. Disconnect asks first, the row turning into the question; Disconnect
// there sends DELETE /api/me/agents/{id}, which revokes the whole token family. Focus goes to the row's Disconnect
// button after Keep or a failure, and to the panel heading when the row is gone.
export function AgentsPanel({
  agents: initial,
  mcpUrl,
}: {
  agents: ProfileAgent[];
  mcpUrl: string;
}) {
  const [agents, setAgents] = useState(initial);
  const [asking, setAsking] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const disconnectRefs = useRef(new Map<string, HTMLButtonElement>());
  const keepRef = useRef<HTMLButtonElement>(null);

  function ask(agent: ProfileAgent) {
    setAsking(agent.id);
    setNotice(null);
    setError(null);
    // The question is not in the page until it has rendered.
    requestAnimationFrame(() => keepRef.current?.focus());
  }

  function keep(agent: ProfileAgent) {
    setAsking(null);
    // The Disconnect button is not in the page until the question closes.
    requestAnimationFrame(() => disconnectRefs.current.get(agent.id)?.focus());
  }

  async function disconnect(agent: ProfileAgent) {
    setSending(true);
    try {
      await api.del(`/api/me/agents/${agent.id}`);
      setAgents((current) => current.filter((a) => a.id !== agent.id));
      setAsking(null);
      setNotice(`${agent.clientName} disconnected.`);
      requestAnimationFrame(() => headingRef.current?.focus());
    } catch (failure) {
      // Rendered at once: after an await, React may draw later than the next frame, and there would be no button yet.
      flushSync(() => {
        setAsking(null);
        setError(
          failure instanceof ApiError
            ? `Could not disconnect ${agent.clientName}: ${failure.message}`
            : "Can't reach SlideWorks",
        );
      });
      disconnectRefs.current.get(agent.id)?.focus();
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      data-testid="profile-agents"
      aria-labelledby="profile-agents-title"
      className="panel grid grid-cols-1 overflow-hidden"
    >
      <PanelHeader id="profile-agents-title" title="Connected agents" headingRef={headingRef}>
        <p className="text-xs text-ink-muted">
          Agents acting for you over MCP. Disconnect one and it has to sign in again.
        </p>
      </PanelHeader>
      {notice !== null && (
        <p
          role="status"
          data-testid="profile-agents-notice"
          className="px-4 pt-3 text-meta text-ok"
        >
          {notice}
        </p>
      )}
      {error !== null && (
        <p role="alert" data-testid="profile-agents-error" className="px-4 pt-3 text-meta text-bad">
          {error}
        </p>
      )}
      {agents.length === 0 ? (
        <p
          data-testid="profile-agents-empty"
          className="m-4 rounded-panel border border-dashed border-edge-strong p-4 text-center text-meta text-ink-muted"
        >
          No agents are connected.
        </p>
      ) : (
        <table
          aria-labelledby="profile-agents-title"
          className="cards w-full border-collapse text-meta"
        >
          <LedgerHead columns={COLUMNS} />
          <tbody>
            {agents.map((agent) => (
              <tr
                key={agent.id}
                data-testid="profile-agent"
                data-agent-id={agent.id}
                className="border-b border-edge last:border-b-0"
              >
                {asking === agent.id ? (
                  <td colSpan={COLUMNS.length} className="card-line bg-bad-soft px-3 py-2.5">
                    <div
                      data-testid="profile-agent-confirm"
                      className="grid grid-cols-1 gap-2 max-list:px-3 max-list:py-2.5"
                    >
                      <p className="text-ink wrap-anywhere">
                        <strong>Disconnect {agent.clientName}?</strong> It stops acting for you
                        straight away. Its next call is refused until you connect it again.
                      </p>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          ref={keepRef}
                          data-testid="profile-agent-keep"
                          aria-label={`Keep ${agent.clientName}`}
                          onClick={() => keep(agent)}
                          className="btn-ghost bg-panel"
                        >
                          Keep
                        </button>
                        <button
                          type="button"
                          data-testid="profile-agent-confirm-disconnect"
                          aria-label={`Disconnect ${agent.clientName}`}
                          disabled={sending}
                          onClick={() => void disconnect(agent)}
                          className="btn-danger"
                        >
                          Disconnect
                        </button>
                      </div>
                    </div>
                  </td>
                ) : (
                  <>
                    <td className="card-title px-3 py-2.5">
                      <span className="flex items-center gap-2.5">
                        <span
                          aria-hidden
                          className="grid size-7 shrink-0 place-items-center rounded-md bg-panel-2 text-xs font-bold text-ink-muted uppercase"
                        >
                          {firstCharacter(agent.clientName)}
                        </span>
                        <span
                          data-testid="profile-agent-name"
                          className="min-w-0 font-semibold text-ink wrap-anywhere"
                        >
                          {agent.clientName}
                        </span>
                      </span>
                    </td>
                    <td
                      data-testid="profile-agent-connected"
                      data-label="Connected"
                      className="px-3 py-2.5 text-ink-muted"
                    >
                      {agent.connectedLabel}
                    </td>
                    <td
                      data-testid="profile-agent-last-used"
                      data-label="Last used"
                      className="px-3 py-2.5 text-ink-muted"
                    >
                      {agent.lastUsedLabel ?? 'Never'}
                    </td>
                    <td className="card-actions px-3 py-2 text-right">
                      <button
                        type="button"
                        data-testid="profile-agent-disconnect"
                        aria-label={`Disconnect ${agent.clientName}`}
                        ref={(node) => {
                          if (node === null) disconnectRefs.current.delete(agent.id);
                          else disconnectRefs.current.set(agent.id, node);
                        }}
                        onClick={() => ask(agent)}
                        className="btn-ghost"
                      >
                        Disconnect
                      </button>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div
        data-testid="profile-mcp"
        className="flex flex-wrap items-center gap-2 border-t border-edge p-4 text-meta text-ink"
      >
        <span className="w-full text-ink-muted">To connect an agent, add this MCP server:</span>
        <McpAddress mcpUrl={mcpUrl} />
      </div>
    </section>
  );
}
