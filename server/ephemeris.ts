import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { SOLAR_PLANETS, historyEpochs, parseHorizonsVectors, type PlanetEphemeris, type PlanetHistory, type SolarVector } from "../src/solar-system";

// JPL permits one upstream request at a time. Share this queue and deduplicate
// in-flight requests across all clients, including React StrictMode remounts.
let queue: Promise<unknown> = Promise.resolve();
const inFlight = new Map<string, Promise<PlanetEphemeris>>();
const memory = new Map<string, PlanetEphemeris>();
const cacheRoot = path.resolve(process.cwd(), ".cache/solar-system");
const MAX_AGE = 30 * 86400_000;
let backoffUntil = 0;

type SolarPlanet = typeof SOLAR_PLANETS[number];
async function requestVectors(planet: SolarPlanet, times: Record<string, string>, count: number) {
  const request = queue.catch(() => {}).then(async () => {
    if (Date.now() < backoffUntil) throw new Error("JPL is temporarily unavailable. Please retry in a minute.");
    const params = { format: "json", COMMAND: planet.target, OBJ_DATA: "NO", MAKE_EPHEM: "YES", EPHEM_TYPE: "VECTORS", CENTER: "500@10", ...times, TIME_TYPE: "UT", REF_PLANE: "ECLIPTIC", REF_SYSTEM: "ICRF", OUT_UNITS: "AU-D", VEC_TABLE: "2", VEC_CORR: "NONE", CSV_FORMAT: "YES" };
    const url = new URL("https://ssd.jpl.nasa.gov/api/horizons.api");
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, k === "format" ? v : `'${v}'`);
    try {
      const response = await fetch(url, { headers: { "User-Agent": "Prompthon-Education/0.0.0 (+https://github.com/Prompthon-IO/education)" }, signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`Horizons HTTP ${response.status}`);
      const json = await response.json() as { result?: string; error?: string; signature?: { version?: string } };
      if (!json.signature?.version || !["1.2", "1.3"].includes(json.signature.version)) throw new Error("Horizons API version changed; the parser needs review.");
      if (json.error || !json.result) throw new Error("Horizons did not return planetary vectors for this date.");
      return { samples: parseHorizonsVectors(json.result, count), version: json.signature.version };
    } catch (error) { backoffUntil = Date.now() + 60_000; throw error; }
  });
  queue = request;
  return request;
}
const julian = (epoch: string) => Date.parse(epoch) / 86400_000 + 2440587.5;
async function persist(file: string, data: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${crypto.randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(data));
  await rename(temporary, file);
}

async function load(planet: typeof SOLAR_PLANETS[number], epoch: string): Promise<PlanetEphemeris> {
  const key = `${planet.id}-${epoch.replace(/[^0-9]/g, "")}`;
  if (memory.has(key)) return memory.get(key)!;
  if (inFlight.has(key)) return inFlight.get(key)!;
  const task = (async () => {
    const file = path.join(cacheRoot, `${key}.json`);
    try {
      const cached = JSON.parse(await readFile(file, "utf8")) as PlanetEphemeris;
      if (cached.id === planet.id && cached.epoch === epoch && cached.samples.length === 181 && Date.now() - Date.parse(cached.fetchedAt) < MAX_AGE) { memory.set(key, cached); return cached; }
    } catch { /* Missing/expired cache: fetch once, never invent positions. */ }
    const calendar = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");
    const result = await requestVectors(planet, { START_TIME: calendar(new Date(epoch)), STOP_TIME: calendar(new Date(Date.parse(epoch) + planet.days * 86400_000)), STEP_SIZE: "180" }, 181);
    if (Math.abs(result.samples[0].jd - julian(epoch)) > 1e-7) throw new Error("Horizons epoch does not match the requested UTC time.");
    const data: PlanetEphemeris = { id: planet.id, epoch, fetchedAt: new Date().toISOString(), source: "NASA/JPL Horizons", target: planet.target, ...result };
    memory.set(key, data);
    if (memory.size > 64) memory.delete(memory.keys().next().value!);
    try { await persist(file, data); } catch { /* The memory cache remains available on a read-only disk. */ }
    return data;
  })();
  inFlight.set(key, task);
  try { return await task; } finally { inFlight.delete(key); }
}

type CachedHour = { epoch: string; vector: SolarVector; fetchedAt: string; version: string };
const hourlyStores = new Map<string, Map<string, CachedHour>>();
const historyQueues = new Map<string, Promise<unknown>>();
const historyRequests = new Map<string, Promise<PlanetHistory>>();
async function loadHistory(planet: SolarPlanet, epoch: string): Promise<PlanetHistory> {
  const key = `${planet.id}-${epoch}`;
  if (historyRequests.has(key)) return historyRequests.get(key)!;
  // Serialize read/merge/write per planet as well as the global upstream queue.
  const task = (historyQueues.get(planet.id) || Promise.resolve()).catch(() => {}).then(async () => {
    const file = path.join(cacheRoot, "hourly", `${planet.id}.json`);
    let store = hourlyStores.get(planet.id);
    if (!store) {
      store = new Map();
      try {
        const disk = JSON.parse(await readFile(file, "utf8")) as CachedHour[];
        for (const p of disk) if (p.epoch && p.vector && Object.values(p.vector).every(Number.isFinite) && Math.abs(p.vector.jd - julian(p.epoch)) < 1e-7 && ["1.2", "1.3"].includes(p.version)) store.set(p.epoch, p);
      } catch { /* First visit or invalid cache: fill only absent hours. */ }
      hourlyStores.set(planet.id, store);
    }
    const epochs = historyEpochs(epoch), missing = epochs.filter((time) => !store!.has(time) || Date.now() - Date.parse(store!.get(time)!.fetchedAt) >= MAX_AGE);
    if (missing.length) {
      // TLIST permits non-contiguous gaps in a single request. Already cached
      // hours are never requested again just to fill a gap between them.
      const result = await requestVectors(planet, { TLIST: missing.map((e) => julian(e).toFixed(9)).join(","), TLIST_TYPE: "JD" }, missing.length);
      result.samples.forEach((vector, i) => { if (Math.abs(vector.jd - julian(missing[i])) > 1e-7) throw new Error("JPL hourly response has a missing or mismatched epoch."); });
      const fetchedAt = new Date().toISOString();
      result.samples.forEach((vector, i) => store!.set(missing[i], { epoch: missing[i], vector, fetchedAt, version: result.version }));
      // Bounded persistent cache: over a month of hourly samples per planet.
      while (store.size > 1000) store.delete(store.keys().next().value!);
      try { await persist(file, [...store.values()]); } catch { /* Keep the session cache if disk persistence fails. */ }
    }
    const points = epochs.map((e) => store!.get(e)!);
    return { id: planet.id, epoch, startEpoch: epochs[0], fetchedAt: points.map((p) => p.fetchedAt).sort().slice(-1)[0], source: "NASA/JPL Horizons" as const, version: points[0].version, target: planet.target, samples: points.map((p) => p.vector), filledHours: missing.length };
  });
  historyQueues.set(planet.id, task); historyRequests.set(key, task);
  try { return await task; } finally { historyRequests.delete(key); }
}

export async function ephemerisMiddleware(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url || "/", "http://localhost");
  const history = url.pathname.startsWith("/api/ephemeris-history/");
  if (!history && !url.pathname.startsWith("/api/ephemeris/")) { next(); return; }
  res.setHeader("Content-Type", "application/json");
  const send = (status: number, body: unknown) => { res.statusCode = status; res.end(JSON.stringify(body)); };
  if (req.method !== "GET") { send(405, { error: "Use GET." }); return; }
  const planet = SOLAR_PLANETS.find((p) => url.pathname === `/api/${history ? "ephemeris-history" : "ephemeris"}/${p.id}`), raw = url.searchParams.get("epoch") || "", date = new Date(raw);
  if (!planet || !Number.isFinite(date.getTime()) || date.getUTCFullYear() < 2000 || date.getUTCFullYear() > 2035 || date.getUTCMinutes() !== 0 || date.getUTCSeconds() !== 0 || date.getUTCMilliseconds() !== 0) { send(400, { error: "Choose a planet and a UTC hour between 2000 and 2035." }); return; }
  try { const data = await (history ? loadHistory(planet, date.toISOString()) : load(planet, date.toISOString())); res.setHeader("Cache-Control", history ? "no-cache" : "public, max-age=3600"); send(200, data); }
  catch (error) { send(502, { error: error instanceof Error ? error.message : "Horizons is unavailable. Please retry later." }); }
}
