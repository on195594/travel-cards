export const MCP_TOOL_CALLS_PER_MINUTE = 120;
const windowMs = 60_000;

// In-process fixed window: the app runs as a single container, and a restart resetting the counters is acceptable.
const windows = new Map<string, { window: number; count: number }>();

// The actor label comes from the authenticated grant, never client-supplied metadata.
export function consumeMcpToolCall(actorLabel: string): number {
  const now = Date.now();
  const window = Math.floor(now / windowMs);
  const current = windows.get(actorLabel);
  const counter = current?.window === window ? current : { window, count: 0 };
  counter.count += 1;
  windows.set(actorLabel, counter);
  if (windows.size > 10_000) {
    for (const [label, entry] of windows) if (entry.window < window) windows.delete(label);
  }
  return counter.count > MCP_TOOL_CALLS_PER_MINUTE ? Math.max(1, Math.ceil(((window + 1) * windowMs - now) / 1000)) : 0;
}
