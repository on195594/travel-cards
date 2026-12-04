import { vi } from "vitest";

// Outside a Next.js request there is no incremental cache: run cached readers directly and record invalidations.
vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  revalidateTag: vi.fn(),
}));
