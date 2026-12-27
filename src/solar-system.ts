export const AU_KM = 149_597_870.7;
export const SOLAR_PLANETS = [
  { id: "mercury", name: "Mercury", target: "199", color: "#b8ada2", days: 87.969, radius: 4 },
  { id: "venus", name: "Venus", target: "299", color: "#e4bb7d", days: 224.701, radius: 6 },
  { id: "earth", name: "Earth", target: "399", color: "#70b8e5", days: 365.256, radius: 6 },
  { id: "mars", name: "Mars", target: "499", color: "#e89172", days: 686.98, radius: 5 },
  { id: "jupiter", name: "Jupiter", target: "599", color: "#ddbd9e", days: 4332.589, radius: 10 },
  { id: "saturn", name: "Saturn", target: "699", color: "#e5d29a", days: 10759.22, radius: 9 },
  { id: "uranus", name: "Uranus", target: "799", color: "#8bd0d8", days: 30685.4, radius: 7 },
  { id: "neptune", name: "Neptune", target: "899", color: "#8c9fe7", days: 60189, radius: 7 },
] as const;
export type SolarPlanetId = typeof SOLAR_PLANETS[number]["id"];
export type SolarVector = { jd: number; x: number; y: number; z: number; vx: number; vy: number; vz: number };
export type PlanetEphemeris = { id: SolarPlanetId; epoch: string; fetchedAt: string; source: "NASA/JPL Horizons"; version: string; target: string; samples: SolarVector[] };
export type SolarSnapshot = { epoch: string; planets: PlanetEphemeris[] };
export type PlanetHistory = PlanetEphemeris & { startEpoch: string; filledHours: number };
export type SolarHistory = { epoch: string; startEpoch: string; planets: PlanetHistory[] };
export type DistanceScale = "linear" | "log";
/** A continuous radial log transform with finite, visible Sun at r=0.
 * Apply the same transform to planet markers, traces and reference rings.
 */
export function displayRadius(au: number, scale: DistanceScale) { return scale === "log" ? Math.log10(1 + au / .1) : au; }
export function projectSolar(v: Pick<SolarVector, "x" | "y">, scale: DistanceScale) {
  const r = Math.hypot(v.x, v.y), d = displayRadius(r, scale);
  return r > 0 ? { x: v.x / r * d, y: v.y / r * d } : { x: 0, y: 0 };
}
export function projectSolar3D(v: Pick<SolarVector, "x" | "y" | "z">, scale: DistanceScale) {
  const r = Math.hypot(v.x, v.y, v.z), factor = r > 0 ? displayRadius(r, scale) / r : 0;
  return { x: v.x * factor, y: v.y * factor, z: v.z * factor };
}
export function solarSpatial(v: Pick<SolarVector, "x" | "y" | "z" | "vx" | "vy" | "vz">) {
  const hx = v.y * v.vz - v.z * v.vy, hy = v.z * v.vx - v.x * v.vz, hz = v.x * v.vy - v.y * v.vx, h = Math.hypot(hx, hy, hz);
  return { longitude: Math.atan2(v.y, v.x) * 180 / Math.PI, latitude: Math.atan2(v.z, Math.hypot(v.x, v.y)) * 180 / Math.PI, inclination: h > 0 ? Math.acos(Math.max(-1, Math.min(1, hz / h))) * 180 / Math.PI : null };
}
/** 25 inclusive hourly points cover the preceding 24 hours. */
export function historyEpochs(end: string) { return Array.from({ length: 25 }, (_, i) => new Date(Date.parse(end) - (24 - i) * 3600_000).toISOString()); }
/** Display interpolation only: cached hourly samples are never overwritten. */
export function historyFrame(history: SolarHistory, progress: number) {
  const index = Math.max(0, Math.min(24, progress * 24)), lo = Math.floor(index), hi = Math.min(24, lo + 1), f = index - lo;
  const epoch = new Date(Date.parse(history.startEpoch) + index * 3600_000).toISOString();
  const planets = history.planets.map((p) => {
    const a = p.samples[lo], b = p.samples[hi];
    const vector = Object.fromEntries((Object.keys(a) as (keyof SolarVector)[]).map((key) => [key, a[key] + (b[key] - a[key]) * f])) as SolarVector;
    return { id: p.id, vector };
  });
  return { epoch, interpolated: f > 1e-8 && f < 1 - 1e-8, planets };
}
export function parseHorizonsVectors(result: string, expectedCount = 181): SolarVector[] {
  const data = result.split("$$SOE")[1]?.split("$$EOE")[0];
  if (!data) throw new Error("Horizons returned no ephemeris table.");
  const samples = data.trim().split(/\r?\n/).map((line) => {
    const cells = line.split(",").map((v) => v.trim());
    const [jd, x, y, z, vx, vy, vz] = [0, 2, 3, 4, 5, 6, 7].map((i) => Number(cells[i]?.replace(/[dD]/g, "E")));
    if (cells.length < 8 || ![jd, x, y, z, vx, vy, vz].every(Number.isFinite)) throw new Error("Unexpected Horizons vector format.");
    return { jd, x, y, z, vx, vy, vz };
  });
  if (samples.length !== expectedCount || samples.some((s, i) => i > 0 && s.jd <= samples[i - 1].jd)) throw new Error("Incomplete or unordered Horizons ephemeris.");
  return samples;
}
export function epochHour(date = new Date()) { const d = new Date(date); d.setUTCMinutes(0, 0, 0); return d.toISOString(); }
