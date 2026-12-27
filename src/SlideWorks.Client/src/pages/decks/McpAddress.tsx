import { useRef } from 'react';
import { useCopyText, type CopyState } from '../../components/useCopyText';

const COPY_LABEL: Record<CopyState, string> = {
  idle: 'Copy',
  copied: 'Copied',
  failed: 'Select and copy',
};

// The MCP server URL with a copy button, in the library's banner and on the profile.
export function McpAddress({ mcpUrl }: { mcpUrl: string }) {
  const urlRef = useRef<HTMLElement>(null);
  const copy = useCopyText(urlRef);

  return (
    <>
      <code
        ref={urlRef}
        data-testid="connect-mcp-url"
        className="min-w-0 wrap-anywhere select-all rounded-md border border-edge bg-panel px-2 py-1 font-mono text-[12.5px]"
      >
        {mcpUrl}
      </code>
      <button
        type="button"
        data-testid="connect-copy"
        className="rounded-md border border-edge-strong bg-panel px-3 py-1.5 text-meta font-medium text-ink pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        onClick={() => copy.copy(mcpUrl)}
      >
        {COPY_LABEL[copy.state]}
      </button>
    </>
  );
}
