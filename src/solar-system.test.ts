import { describe, expect, it } from "vitest";
import { displayRadius, epochHour, historyEpochs, historyFrame, parseHorizonsVectors, projectSolar, projectSolar3D, solarSpatial, type SolarHistory } from "./solar-system";
import { advanceHistory } from "./solar-playback";
describe("JPL ephemeris and display scales", () => {
  const table = `header\n$$SOE\n${Array.from({ length: 181 }, (_, i) => `${2461352.5 + i}, A.D. example UT, 6.980240708558278E-01, 7.033937815818428E-01, -4.509942066819792D-05, -1.249482972896296E-02, 1.205984921376786E-02, -4.020283276212856E-07,`).join("\n")}\n$$EOE\nfooter`;
  it("parses the actual Horizons CSV vector column order and units", () => {
    const data = parseHorizonsVectors(table);
    expect(data[0].x).toBeCloseTo(.6980240708558278, 10);
    expect(data[0].y).toBeCloseTo(.7033937815818428, 10);
    expect(data[0].z).toBeCloseTo(-.00004509942066819792, 10);
    expect(data[0].vx).toBeCloseTo(-.01249482972896296, 10);
    expect(data.slice(-1)[0].jd).toBe(2461532.5);
  });
  it("rejects missing, malformed or unordered data instead of drawing invented positions", () => {
    expect(() => parseHorizonsVectors("Horizons error")).toThrow();
    expect(() => parseHorizonsVectors(table.replace("6.980240708558278E-01", "bad"))).toThrow();
    expect(() => parseHorizonsVectors(table.replace("2461353.5", "2461352.5"))).toThrow();
  });
  it("preserves direction, applies one continuous radial transform and retains input coordinates", () => {
    const vector = { x: -3, y: 4, z: 1 };
    expect(projectSolar(vector, "linear")).toEqual({ x: -3, y: 4 });
    const log = projectSolar(vector, "log");
    expect(log.x / log.y).toBeCloseTo(-3 / 4, 12);
    expect(Math.hypot(log.x, log.y)).toBeCloseTo(Math.log10(51), 12);
    expect(vector).toEqual({ x: -3, y: 4, z: 1 });
    expect(projectSolar({ x: 0, y: 0 }, "log")).toEqual({ x: 0, y: 0 });
    expect(displayRadius(30, "log") / displayRadius(1, "log")).toBeLessThan(3);
  });
  it("rounds snapshot epochs consistently to the UTC hour", () => {
    expect(epochHour(new Date("2026-11-08T13:47:52-05:00"))).toBe("2026-11-08T18:00:00.000Z");
  });
  it("preserves 3D direction and nonzero orbital height in logarithmic distance", () => {
    const v = { x: 3, y: 4, z: 12 }, p = projectSolar3D(v, "log");
    expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(Math.log10(131), 12);
    expect(p.z / p.x).toBeCloseTo(4, 12);
    expect(Math.atan2(p.z, Math.hypot(p.x, p.y))).toBeCloseTo(Math.atan2(12, 5), 12);
    expect(projectSolar3D(v, "linear")).toEqual(v);
    expect(projectSolar3D({ x: 0, y: 0, z: 0 }, "log")).toEqual({ x: 0, y: 0, z: 0 });
  });
  it("derives orbital inclination from all three angular-momentum components", () => {
    expect(solarSpatial({ x: 1, y: 0, z: 0, vx: 0, vy: 1, vz: 0 }).inclination).toBeCloseTo(0);
    expect(solarSpatial({ x: 1, y: 0, z: 0, vx: 0, vy: 0, vz: 1 }).inclination).toBeCloseTo(90);
    expect(solarSpatial({ x: 1, y: 0, z: 0, vx: 0, vy: -1, vz: 0 }).inclination).toBeCloseTo(180);
  });
  it("covers exactly 24 hours and interpolates cached XYZ without modifying samples", () => {
    const epoch = "2026-11-08T19:00:00.000Z", epochs = historyEpochs(epoch);
    const history: SolarHistory = { epoch, startEpoch: epochs[0], planets: [{ id: "earth", epoch, startEpoch: epochs[0], source: "NASA/JPL Horizons", version: "1.2", target: "399", fetchedAt: epoch, filledHours: 25, samples: epochs.map((e, i) => ({ jd: Date.parse(e) / 86400_000 + 2440587.5, x: i, y: i * 2, z: i * 3, vx: i * 4, vy: i * 5, vz: i * 6 })) }] };
    const original = JSON.stringify(history);
    expect(epochs).toHaveLength(25);
    expect(Date.parse(epochs[24]) - Date.parse(epochs[0])).toBe(24 * 3600_000);
    expect(historyFrame(history, 0).planets[0].vector).toEqual(history.planets[0].samples[0]);
    expect(historyFrame(history, 1).planets[0].vector).toEqual(history.planets[0].samples[24]);
    const half = historyFrame(history, 6.5 / 24);
    expect(half.interpolated).toBe(true);
    expect(half.planets[0].vector).toMatchObject({ x: 6.5, y: 13, z: 19.5, vx: 26, vy: 32.5, vz: 39 });
    expect(half.epoch).toBe("2026-11-08T01:30:00.000Z");
    expect(historyFrame(history, 6 / 24).interpolated).toBe(false);
    expect(JSON.stringify(history)).toBe(original);
  });
  it("loops in both directions and clamps non-looping playback to the window", () => {
    expect(advanceHistory(.99, .03, true)).toBeCloseTo(.02);
    expect(advanceHistory(.01, -.03, true)).toBeCloseTo(.98);
    expect(advanceHistory(.99, .03, false)).toBe(1);
    expect(advanceHistory(.01, -.03, false)).toBe(0);
  });
});
