import { atmosphericDensity, circularSpeed, orbitalElements, PLANETS, type OrbitalElements } from "./meteor-physics";

export const EARTH = PLANETS.find((p) => p.id === "earth")!;
export type LaunchBody = "rocket" | "shell" | "payload";
export type LaunchConfig = {
  body: LaunchBody;
  /** km/s, degrees above local horizontal, km above a spherical Earth. */
  speed: number; angle: number; altitude: number;
  mass: number; area: number; drag: number; atmosphere: boolean;
  circularize: boolean;
};
export const LAUNCH_BODIES = {
  rocket: { name: "Rocket", mass: 10_000, area: 10, drag: .3 },
  shell: { name: "Cannonball", mass: 20, area: .025, drag: .47 },
  payload: { name: "Custom object", mass: 100, area: 1, drag: 1 },
};
export const DEFAULT_LAUNCH: LaunchConfig = { body: "rocket", speed: 8, angle: 30, altitude: 0, mass: 10_000, area: 10, drag: .3, atmosphere: false, circularize: false };
export const LAUNCH_PRESETS: { id: string; name: string; question: string; config: LaunchConfig }[] = [
  { id: "cannon", name: "Cannonball", question: "A faster throw travels farther. Can it miss the ground completely?", config: { ...DEFAULT_LAUNCH, body: "shell", mass: 20, area: .025, drag: .47, speed: .8, angle: 45 } },
  { id: "suborbital", name: "Fall back", question: "This rocket reaches space. Why does it still return to Earth?", config: DEFAULT_LAUNCH },
  { id: "orbit", name: "Circular orbit", question: "Already 300 km up: aim along the horizon, not straight up.", config: { ...DEFAULT_LAUNCH, altitude: 300, speed: circularSpeed(EARTH, EARTH.radius + 300_000) / 1000, angle: 0 } },
  { id: "insertion", name: "Launch → orbit", question: "Same ground launch as Fall back. Add a second impulse at the top to raise the low point of the orbit.", config: { ...DEFAULT_LAUNCH, circularize: true } },
  { id: "escape", name: "Escape", question: "Above escape speed, an outward trajectory stays unbound in this Earth-only model.", config: { ...DEFAULT_LAUNCH, speed: 11.5, angle: 60 } },
  { id: "vertical", name: "Straight up", question: "10 km/s straight up: very high, but is height enough to make an orbit?", config: { ...DEFAULT_LAUNCH, speed: 10, angle: 90 } },
];
export type LaunchFrame = { t: number; x: number; y: number; vx: number; vy: number; altitude: number; speed: number };
export type LaunchOutcome = "impact" | "orbit" | "decaying" | "escaped" | "bound" | "unresolved";
export const LAUNCH_OUTCOMES: Record<LaunchOutcome, string> = { impact: "Falls back", orbit: "In orbit", decaying: "Decaying orbit", escaped: "Escapes Earth", bound: "Bound · unresolved", unresolved: "Still in flight" };
export const LAUNCH_COLORS: Record<LaunchOutcome, string> = { impact: "#ffb078", orbit: "#7cddba", decaying: "#f4ce7e", escaped: "#acb5ff", bound: "#f4ce7e", unresolved: "#b0c3d7" };
export type InsertionBurn = { t: number; x: number; y: number; deltaV: number; altitude: number };
export type LaunchRun = {
  frames: LaunchFrame[]; outcome: LaunchOutcome; initialOrbit: OrbitalElements; finalOrbit: OrbitalElements;
  burn: InsertionBurn | null; revolutions: number; maxAltitude: number; dragLoss: number;
};
type State = [number, number, number, number];
const radius = (s: State) => Math.hypot(s[0], s[1]);
const radial = (s: State) => (s[0] * s[2] + s[1] * s[3]) / radius(s);

/** Instant initial impulse, then unpowered RK4 coast. The optional second
 * impulse sets local circular velocity at the first apogee >= 120 km.
 * No engine, fuel, ablation, Earth rotation or other gravitating bodies.
 */
export function simulateLaunch(config: LaunchConfig): LaunchRun {
  const dragFactor = config.atmosphere ? config.drag * config.area / (2 * config.mass) : 0;
  const density = (s: State) => atmosphericDensity(EARTH, radius(s) - EARTH.radius, 1, 1);
  const derivative = (s: State): State => {
    const r = radius(s), k = EARTH.mu / r ** 3, d = dragFactor * density(s) * Math.hypot(s[2], s[3]);
    return [s[2], s[3], -k * s[0] - d * s[2], -k * s[1] - d * s[3]];
  };
  const advance = (s: State, dt: number): State => {
    const add = (k: State, factor: number) => s.map((v, i) => v + dt * k[i] * factor) as State;
    const a = derivative(s), b = derivative(add(a, .5)), c = derivative(add(b, .5)), d = derivative(add(c, 1));
    return s.map((v, i) => v + dt / 6 * (a[i] + 2 * b[i] + 2 * c[i] + d[i])) as State;
  };
  const theta = config.angle * Math.PI / 180;
  let state: State = [0, EARTH.radius + config.altitude * 1000, config.speed * 1000 * Math.cos(theta), config.speed * 1000 * Math.sin(theta)];
  const initialOrbit = orbitalElements(EARTH, ...state);
  const frames: LaunchFrame[] = [];
  let t = 0, burn: InsertionBurn | null = null, outcome: LaunchOutcome = "unresolved", maxAltitude = config.altitude * 1000, dragLoss = 0, swept = 0;
  const record = () => {
    const f = { t, x: state[0], y: state[1], vx: state[2], vy: state[3], altitude: Math.max(0, radius(state) - EARTH.radius), speed: Math.hypot(state[2], state[3]) };
    if (frames.length && frames[frames.length - 1].t === t) frames[frames.length - 1] = f;
    else frames.push(f);
  };
  record();
  // Ten days is an observation window, not a claim of long-term stability.
  const limit = 10 * 86400;
  for (let step = 0; step < 100_000 && t < limit; step++) {
    const r = radius(state), h = Math.max(0, r - EARTH.radius), speed = Math.hypot(state[2], state[3]);
    const dragRate = dragFactor * density(state) * speed;
    const dt = Math.min(60, .003 * Math.sqrt(r ** 3 / EARTH.mu), .12 * (h + 100) / Math.max(1, Math.abs(radial(state))), .06 / Math.max(dragRate, 1e-12), limit - t);
    const old = state, oldRadial = radial(old);
    let elapsed = dt, next = advance(old, dt), event = false;
    // Resolve ground contact and the insertion point within the step.
    const contact = radius(next) <= EARTH.radius;
    const apogee = !contact && !burn && config.body === "rocket" && config.circularize && oldRadial > 0 && radial(next) <= 0 && radius(next) - EARTH.radius >= 120_000;
    if (contact || apogee) {
      let low = 0, high = dt;
      for (let i = 0; i < 32; i++) {
        const mid = (low + high) / 2, s = advance(old, mid);
        if (contact ? radius(s) > EARTH.radius : radial(s) > 0) low = mid; else high = mid;
      }
      elapsed = (low + high) / 2; next = advance(old, elapsed);
    }
    state = next; t += elapsed;
    dragLoss += dragFactor * density(old) * speed ** 3 * elapsed;
    maxAltitude = Math.max(maxAltitude, radius(state) - EARTH.radius);
    swept += Math.abs(Math.atan2(old[0] * state[1] - old[1] * state[0], old[0] * state[0] + old[1] * state[1]));
    if (apogee) {
      const rBurn = radius(state), circular = circularSpeed(EARTH, rBurn);
      const sign = state[1] * state[2] - state[0] * state[3] >= 0 ? 1 : -1;
      const vx = sign * state[1] / rBurn * circular, vy = -sign * state[0] / rBurn * circular;
      burn = { t, x: state[0], y: state[1], altitude: rBurn - EARTH.radius, deltaV: Math.hypot(vx - state[2], vy - state[3]) };
      state = [state[0], state[1], vx, vy]; swept = 0; event = true;
    }
    const orbit = orbitalElements(EARTH, ...state);
    if (contact) outcome = "impact";
    else if (orbit.energy >= 0 && radius(state) >= Math.max(8 * EARTH.radius, (EARTH.radius + config.altitude * 1000) * 1.5) && radial(state) > 0) outcome = "escaped";
    else if (swept >= 4 * Math.PI && orbit.energy < 0 && orbit.periapsis > EARTH.radius + 1) {
      outcome = config.atmosphere && atmosphericDensity(EARTH, orbit.periapsis - EARTH.radius, 1, 1) > 1e-8 ? "decaying" : "orbit";
    }
    if (step % 3 === 0 || event || outcome !== "unresolved") record();
    if (outcome !== "unresolved") break;
  }
  record();
  const finalOrbit = orbitalElements(EARTH, ...state);
  if (outcome === "unresolved" && finalOrbit.energy < 0) outcome = "bound";
  return { frames, outcome, initialOrbit, finalOrbit, burn, revolutions: swept / (2 * Math.PI), maxAltitude, dragLoss };
}

export function launchTime(t: number) {
  if (t >= 86400) return `${Math.floor(t / 86400)}d ${Math.floor(t % 86400 / 3600)}h`;
  if (t >= 3600) return `${Math.floor(t / 3600)}h ${Math.floor(t % 3600 / 60)}m`;
  if (t >= 60) return `${Math.floor(t / 60)}m ${Math.floor(t % 60)}s`;
  return `${t.toFixed(1)} s`;
}
