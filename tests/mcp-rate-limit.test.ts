import { afterEach, describe, expect, it, vi } from "vitest";
import { consumeMcpToolCall, MCP_TOOL_CALLS_PER_MINUTE } from "@/lib/mcp/rate-limit";

afterEach(() => vi.restoreAllMocks());

describe("MCP tool rate limits", () => {
  it("admits 120 calls per grant per minute and isolates other grants", () => {
    vi.spyOn(Date, "now").mockReturnValue(Math.floor(Date.now() / 60_000) * 60_000 + 1_000);
    const decisions = Array.from({ length: MCP_TOOL_CALLS_PER_MINUTE + 10 }, () => consumeMcpToolCall("rate-test-burst"));
    expect(decisions.filter((retryAfter) => retryAfter === 0)).toHaveLength(MCP_TOOL_CALLS_PER_MINUTE);
    expect(decisions.slice(MCP_TOOL_CALLS_PER_MINUTE)).toEqual(Array(10).fill(59));
    expect(consumeMcpToolCall("rate-test-other")).toBe(0);
  });

  it("starts a new window at the minute boundary", () => {
    const start = Math.floor(Date.now() / 60_000) * 60_000 + 120_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(start + 59_001);
    for (let i = 0; i < MCP_TOOL_CALLS_PER_MINUTE; i += 1) consumeMcpToolCall("rate-test-reset");
    expect(consumeMcpToolCall("rate-test-reset")).toBe(1);
    clock.mockReturnValue(start + 60_000);
    expect(consumeMcpToolCall("rate-test-reset")).toBe(0);
  });
});
