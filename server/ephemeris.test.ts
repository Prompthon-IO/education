import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { historyEpochs } from "../src/solar-system";

describe("persistent hourly JPL cache", () => {
  let root: string, middleware: typeof import("./ephemeris").ephemerisMiddleware;
  const requested: number[][] = [];
  let active = 0, maxActive = 0, omitLast = false;
  const fakeFetch = vi.fn(async (input: URL) => {
    const times = input.searchParams.get("TLIST")!.replace(/'/g, "").split(",").map(Number);
    requested.push(times); active++; maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, 5)); active--;
    const result = `$$SOE\n${(omitLast ? times.slice(0, -1) : times).map((jd) => `${jd}, UT date, 1, 2, 3, .01, .02, .03,`).join("\n")}\n$$EOE`;
    return new Response(JSON.stringify({ signature: { version: "1.2" }, result }), { status: 200 });
  });
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "education-ephemeris-test-"));
    vi.spyOn(process, "cwd").mockReturnValue(root); vi.stubGlobal("fetch", fakeFetch); vi.resetModules(); fakeFetch.mockClear(); requested.length = 0; active = 0; maxActive = 0; omitLast = false;
    middleware = (await import("./ephemeris")).ephemerisMiddleware;
  });
  afterEach(async () => { vi.unstubAllGlobals(); vi.restoreAllMocks(); await rm(root, { recursive: true, force: true }); });
  const get = async (id: string, epoch = "2026-11-08T19:00:00.000Z") => {
    let body = "";
    const res = { statusCode: 0, setHeader: vi.fn(), end: (s: string) => { body = s; } };
    await middleware({ method: "GET", url: `/api/ephemeris-history/${id}?epoch=${encodeURIComponent(epoch)}` } as IncomingMessage, res as unknown as ServerResponse, () => { throw new Error("Unexpected route fallthrough"); });
    return { status: res.statusCode, data: JSON.parse(body) };
  };
  it("fills a day once, reuses it, and requests only the new hour after advancing", async () => {
    const first = await get("earth"), repeat = await get("earth");
    expect(first.status).toBe(200); expect(first.data.filledHours).toBe(25); expect(repeat.data.filledHours).toBe(0); expect(fakeFetch).toHaveBeenCalledTimes(1);
    const later = await get("earth", "2026-11-08T20:00:00.000Z");
    expect(later.data.filledHours).toBe(1); expect(requested.map((t) => t.length)).toEqual([25, 1]);
    expect(later.data.samples.slice(0, 24)).toEqual(first.data.samples.slice(1));
  });
  it("loads persisted samples and fills only non-contiguous holes", async () => {
    const epochs = historyEpochs("2026-11-08T19:00:00.000Z"), holes = [4, 18], file = path.join(root, ".cache/solar-system/hourly/earth.json");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(epochs.flatMap((epoch, i) => holes.includes(i) ? [] : [{ epoch, vector: { jd: Date.parse(epoch) / 86400_000 + 2440587.5, x: 1, y: 2, z: 3, vx: .01, vy: .02, vz: .03 }, fetchedAt: new Date().toISOString(), version: "1.2" }])));
    const result = await get("earth");
    expect(result.data.filledHours).toBe(2);
    expect(requested[0]).toEqual(holes.map((i) => Number((Date.parse(epochs[i]) / 86400_000 + 2440587.5).toFixed(9))));
    expect(JSON.parse(await readFile(file, "utf8"))).toHaveLength(25);
  });
  it("deduplicates simultaneous clients and serializes all upstream requests", async () => {
    const results = await Promise.all([get("earth"), get("earth"), get("mars")]);
    expect(results.every((r) => r.status === 200)).toBe(true); expect(fakeFetch).toHaveBeenCalledTimes(2); expect(maxActive).toBe(1);
  });
  it("rejects an incomplete window and backs off without persisting partial data", async () => {
    omitLast = true;
    const first = await get("earth"), second = await get("mars");
    expect(first.status).toBe(502); expect(second.status).toBe(502); expect(fakeFetch).toHaveBeenCalledTimes(1);
    await expect(readFile(path.join(root, ".cache/solar-system/hourly/earth.json"))).rejects.toThrow();
  });
});
