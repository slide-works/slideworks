import { McpAddress } from './McpAddress';

// "Connect an agent": the MCP server URL with a copy button. The library shows
// it until the presenter's first agent connects (connect.show).
export function ConnectBanner({ mcpUrl }: { mcpUrl: string }) {
  return (
    <div
      data-testid="connect-banner"
      className="flex flex-wrap items-center gap-3 rounded-panel border border-accent/25 bg-accent-soft px-4 py-3 text-meta text-ink"
    >
      <svg
        aria-hidden
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="shrink-0 text-accent-dark"
      >
        <path d="M9 17H7a5 5 0 0 1 0-10h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8" />
      </svg>
      <span>
        <b className="text-accent-dark">Connect an agent:</b> add this MCP server, then ask it to
        &ldquo;make a deck about …&rdquo;
      </span>
      <McpAddress mcpUrl={mcpUrl} />
    </div>
  );
}
