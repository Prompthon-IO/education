import { describe, expect, it } from "vitest";
import { circularSpeed, escapeSpeed } from "./meteor-physics";
import { DEFAULT_LAUNCH, EARTH, LAUNCH_PRESETS, simulateLaunch } from "./launch-physics";

const preset = (id: string) => LAUNCH_PRESETS.find((p) => p.id === id)!.config;
describe("Earth outward launch", () => {
  it("distinguishes ground return, verified orbit and escape", () => {
    for (const [id, expected] of [["cannon", "impact"], ["suborbital", "impact"], ["vertical", "impact"], ["orbit", "orbit"], ["insertion", "orbit"], ["escape", "escaped"]] as const) {
      const run = simulateLaunch(preset(id));
      expect(run.outcome, id).toBe(expected);
      expect(run.frames.every((f) => Object.values(f).every(Number.isFinite)), id).toBe(true);
      expect(run.frames.every((f, i) => i === 0 || f.t > run.frames[i - 1].t), id).toBe(true);
      if (expected === "impact") expect(Math.hypot(run.frames.slice(-1)[0].x, run.frames.slice(-1)[0].y)).toBeCloseTo(EARTH.radius, 3);
      if (expected === "orbit") expect(run.revolutions).toBeGreaterThanOrEqual(2);
      if (expected === "escaped") expect(run.finalOrbit.energy).toBeGreaterThan(0);
    }
  });
  it("needs horizontal velocity as well as altitude for orbit", () => {
    const speed = circularSpeed(EARTH, EARTH.radius + 300_000) / 1000;
    expect(simulateLaunch({ ...DEFAULT_LAUNCH, altitude: 300, speed, angle: 0 }).outcome).toBe("orbit");
    expect(simulateLaunch({ ...DEFAULT_LAUNCH, altitude: 300, speed, angle: 90 }).outcome).toBe("impact");
    const ground = simulateLaunch({ ...DEFAULT_LAUNCH, speed: 8, angle: 20 });
    expect(ground.initialOrbit.energy).toBeLessThan(0);
    expect(ground.outcome).toBe("impact");
    expect(ground.frames[0].altitude).toBe(0); // No artificial start above atmosphere.
  });
  it("adds and accounts for the apogee impulse; cannonballs cannot apply it", () => {
    const run = simulateLaunch(preset("insertion")), baseline = simulateLaunch(preset("suborbital"));
    expect(run.burn).not.toBeNull();
    expect(run.burn!.deltaV).toBeGreaterThan(0);
    expect(run.burn!.altitude).toBeGreaterThan(120_000);
    expect(run.burn!.altitude).toBeCloseTo(baseline.maxAltitude, -2);
    expect(run.finalOrbit.eccentricity).toBeLessThan(1e-6);
    expect(run.finalOrbit.periapsis).toBeGreaterThan(EARTH.radius + 120_000);
    expect(simulateLaunch({ ...preset("insertion"), body: "shell" }).burn).toBeNull();
    expect(simulateLaunch({ ...preset("insertion"), speed: .8 }).burn).toBeNull();
    expect(simulateLaunch({ ...preset("escape"), circularize: true }).burn).toBeNull();
  });
  it("conserves vacuum energy and angular momentum, independently of object mass", () => {
    const run = simulateLaunch(preset("orbit"));
    expect(run.finalOrbit.energy / run.initialOrbit.energy).toBeCloseTo(1, 8);
    expect(run.finalOrbit.angularMomentum / run.initialOrbit.angularMomentum).toBeCloseTo(1, 8);
    expect(run.finalOrbit.periapsis).toBeCloseTo(EARTH.radius + 300_000, 2);
    const heavy = simulateLaunch({ ...preset("suborbital"), mass: 100000, area: 20 });
    const light = simulateLaunch({ ...preset("suborbital"), mass: 1, area: .005 });
    expect(heavy.frames.slice(-1)[0]).toEqual(light.frames.slice(-1)[0]);
  });
  it("dissipates energy with drag and handles zero speed and near-escape runs", () => {
    const config = { ...preset("cannon"), atmosphere: true };
    const air = simulateLaunch(config), vacuum = simulateLaunch({ ...config, atmosphere: false });
    expect(air.outcome).toBe("impact");
    expect(air.maxAltitude).toBeLessThan(vacuum.maxAltitude);
    expect(air.finalOrbit.energy).toBeLessThan(air.initialOrbit.energy);
    for (const c of [{ ...DEFAULT_LAUNCH, speed: 0 }, { ...DEFAULT_LAUNCH, speed: escapeSpeed(EARTH) / 1000 * .9999, angle: 90 }, { ...DEFAULT_LAUNCH, speed: 16, atmosphere: true, mass: 1, area: 50, drag: 2 }]) {
      const run = simulateLaunch(c);
      expect(run.frames.length).toBeGreaterThan(1);
      expect(run.frames.every((f) => Object.values(f).every(Number.isFinite))).toBe(true);
      expect(run.outcome).not.toBe("orbit");
    }
  });
});
