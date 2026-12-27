import { useMemo, useState } from "react";
import { Globe2, Rocket, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LabCheck, LabExperience, LabPanel, LabRange, LabReadout, LabSelect, useLabPlayback } from "./LabExperience";
import { circularSpeed, escapeSpeed, orbitalElements } from "./meteor-physics";
import { DEFAULT_LAUNCH, EARTH, LAUNCH_BODIES, LAUNCH_OUTCOMES, LAUNCH_PRESETS, launchTime, simulateLaunch, type LaunchBody, type LaunchConfig } from "./launch-physics";
import { LaunchScene } from "./LaunchScene";
import "./launch-lab.css";

export function LaunchLab() {
  const [config, setConfig] = useState<LaunchConfig>({ ...DEFAULT_LAUNCH });
  const [profile, setProfile] = useState(false), [prediction, setPrediction] = useState(true), [zoom, setZoom] = useState(1);
  const run = useMemo(() => simulateLaunch(config), [config]);
  const playback = useLabPlayback(JSON.stringify(config), 18), last = run.frames[run.frames.length - 1], target = playback.progress * last.t;
  let lo = 0, hi = run.frames.length - 1;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (run.frames[mid].t <= target) lo = mid; else hi = mid - 1; }
  const index = playback.progress >= 1 ? run.frames.length - 1 : lo, frame = run.frames[index], complete = playback.progress >= 1;
  const update = (patch: Partial<LaunchConfig>) => setConfig((c) => ({ ...c, ...patch }));
  const orbit = orbitalElements(EARTH, frame.x, frame.y, frame.vx, frame.vy), perigee = (orbit.periapsis - EARTH.radius) / 1000;
  const circular = circularSpeed(EARTH, EARTH.radius + config.altitude * 1000) / 1000, escape = escapeSpeed(EARTH, config.altitude * 1000) / 1000;
  const preset = LAUNCH_PRESETS.find((p) => JSON.stringify(p.config) === JSON.stringify(config));
  const burnOccurred = run.burn && frame.t >= run.burn.t;
  const insight = run.outcome === "impact" ? config.angle === 90 ? "Straight up is not an orbit. Below escape speed, gravity eventually brings the object back, even after it reaches space." : "Reaching space is not the same as reaching orbit. This path intersects Earth. Try Launch → orbit to add a sideways impulse at apogee, or start at 300 km with a horizontal orbital velocity."
    : run.outcome === "orbit" ? run.burn ? "The second impulse adds sideways velocity at apogee and lifts the orbit’s perigee clear of Earth. Turn off apogee insertion to compare the same initial launch." : "The object keeps falling around Earth: enough sideways speed, negative orbital energy, and a perigee above the surface. Two full revolutions are verified in this model."
    : run.outcome === "escaped" ? "This outward path has non-negative orbital energy: it escapes an isolated Earth. The Sun and other bodies are outside this model. Escape speed is a local speed threshold, not a requirement to aim straight up."
    : "A negative energy means bound, but a safe orbit also needs a perigee above the surface. Wide orbits may exceed the observation window; atmosphere can lower the orbit over time.";
  return <LabExperience title="Launch Lab" subtitle="Launch from Earth. Fall back, find an orbit, or escape." icon={<Rocket />}
    modes={<><button aria-pressed={!profile} onClick={() => setProfile(false)}>2D sandbox</button><button aria-pressed={profile} onClick={() => setProfile(true)}>Altitude profile</button></>}
    playback={{ ...playback, step: (d) => playback.seek(run.frames[Math.max(0, Math.min(run.frames.length - 1, index + d))].t / Math.max(last.t, 1e-12)) }} timeLabel={`t = ${launchTime(frame.t)}`} endLabel={`${launchTime(last.t)} simulated · 18s at 1×`}
    toolbar={<><span className="science-scenario-label"><Globe2 size={12} />Earth · outward launch</span><span>{config.atmosphere ? "Air drag on" : "Vacuum"} · {config.circularize && config.body === "rocket" ? "2 impulses" : "1 impulse"}</span></>}
    scene={<LaunchScene config={config} run={run} index={index} profile={profile} prediction={prediction} zoom={zoom} onZoom={setZoom} onVelocity={(speed, angle) => update({ speed, angle })} />}
    settings={<>
      <div className="science-presets meteor-presets" aria-label="Launch scenarios">{LAUNCH_PRESETS.map((p) => <button key={p.id} aria-pressed={preset?.id === p.id} title={p.question} onClick={() => { setConfig({ ...p.config }); setZoom(1); }}>{p.name}</button>)}</div>
      <div className="launch-question"><span>TRY AN EXPERIMENT</span>{preset?.question ?? "Change the speed or angle. Predict the result, then press Play."}</div>
      <LabPanel title="Launch velocity" number="01">
        <LabRange label="Launch speed" value={config.speed} min={0} max={16} step={.01} unit="km/s" onChange={(speed) => update({ speed })} />
        <LabRange label="Elevation angle" value={config.angle} min={0} max={90} unit="°" onChange={(angle) => update({ angle })} hint="0° = along the local horizon · 90° = straight up. Drag the orange velocity handle in the scene." />
        <div className="meteor-speed-actions"><button onClick={() => update({ speed: circular, angle: 0 })}>Circular speed + 0°</button><button onClick={() => update({ speed: escape * 1.03 })}>1.03× escape</button></div>
        <div className="launch-thresholds"><span><i style={{ background: "#519b85" }} />Circular <b>{circular.toFixed(3)} km/s</b></span><span><i style={{ background: "#8c88c8" }} />Escape <b>{escape.toFixed(3)} km/s</b></span><p>At the starting altitude, in vacuum. A circular orbit also needs a horizontal velocity and clearance above the ground.</p></div>
      </LabPanel>
      <LabPanel title="Starting point" number="02">
        <LabRange label="Launch altitude" value={config.altitude} min={0} max={2000} unit="km" onChange={(altitude) => update({ altitude })} hint="0 km = surface launch. Higher settings begin with the object already at altitude; getting it there is not simulated." />
        <div className="meteor-speed-actions"><button onClick={() => update({ altitude: 0 })}>Surface · 0 km</button><button onClick={() => update({ altitude: 300 })}>In space · 300 km</button></div>
      </LabPanel>
      <LabPanel title="Object & insertion" number="03">
        <LabSelect label="Launched object" value={config.body} onChange={(v) => { const body = v as LaunchBody, b = LAUNCH_BODIES[body]; update({ body, mass: b.mass, area: b.area, drag: b.drag, circularize: body === "rocket" && config.circularize }); }}>{Object.entries(LAUNCH_BODIES).map(([id, b]) => <option key={id} value={id}>{b.name}</option>)}</LabSelect>
        {config.body === "rocket" && <LabCheck label="Apogee orbit insertion" checked={config.circularize} onChange={(circularize) => update({ circularize })} />}
        <p className="launch-hint">The initial speed is an instantaneous impulse, then the object coasts. {config.body === "rocket" ? "Insertion adds an idealized second impulse at the first apogee ≥120 km. No continuous engine or fuel model." : "Cannonballs and custom objects have no second impulse."}</p>
        {config.body === "rocket" && config.circularize && <div className="launch-burn-note">{run.burn ? `${burnOccurred ? "Burn applied" : "Planned burn"}: Δv ${(run.burn.deltaV / 1000).toFixed(3)} km/s at ${(run.burn.altitude / 1000).toFixed(0)} km · t ${launchTime(run.burn.t)}` : "No qualifying apogee in this run: insertion needs a bound ascent reaching at least 120 km."}</div>}
      </LabPanel>
      <LabPanel title="Air resistance & body" number="04" open={false}>
        <LabCheck label="Earth atmosphere" checked={config.atmosphere} onChange={(atmosphere) => update({ atmosphere })} />
        <LabRange label="Object mass" value={config.mass} min={1} max={100000} unit="kg" onChange={(mass) => update({ mass })} />
        <LabRange label="Frontal area" value={config.area} min={.005} max={50} step={.005} unit="m²" onChange={(area) => update({ area })} />
        <LabRange label="Drag coefficient" value={config.drag} min={0} max={2} step={.01} unit="Cd" onChange={(drag) => update({ drag })} />
        <p className="launch-hint">In vacuum, mass and shape do not change the trajectory. Air uses a simple exponential density and fixed Cd; heating, breakup and lift are omitted.</p>
      </LabPanel>
      <LabPanel title="Orbit & view" number="05" open={false}>
        <LabCheck label="Predicted trajectory" checked={prediction} onChange={setPrediction} />
        <div className="launch-orbit-data"><span>Current eccentricity <b>{orbit.eccentricity.toFixed(4)}</b></span><span>Current apogee <b>{orbit.apoapsis === null ? "Open trajectory" : `${Math.round((orbit.apoapsis - EARTH.radius) / 1000).toLocaleString()} km`}</b></span><span>Current period <b>{orbit.period ? launchTime(orbit.period) : "Unbound"}</b></span><span>Full-run peak altitude <b>{Math.round(run.maxAltitude / 1000).toLocaleString()} km</b></span></div>
      </LabPanel>
      <Button variant="outline" size="sm" className="w-full" onClick={() => { setConfig({ ...DEFAULT_LAUNCH }); setZoom(1); playback.reset(); }}><RotateCcw size={13} />Restore defaults</Button>
    </>}
    readouts={<>
      <LabReadout label={complete ? "Result" : "Prediction"} value={LAUNCH_OUTCOMES[run.outcome]} detail={run.outcome === "orbit" ? "2 revolutions verified" : run.outcome === "impact" ? "Trajectory meets the surface" : run.outcome === "escaped" ? "Outbound · non-negative energy" : "Within the observation window"} accent />
      <LabReadout label="Altitude" value={`${(frame.altitude / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} km`} detail="Above Earth’s surface · now" />
      <LabReadout label="Speed" value={`${(frame.speed / 1000).toFixed(3)} km/s`} detail={`Local escape ${(escapeSpeed(EARTH, frame.altitude) / 1000).toFixed(3)} km/s`} />
      <LabReadout label="Orbital perigee" value={perigee <= .001 ? "Meets Earth" : `${Math.round(perigee).toLocaleString()} km`} detail="Current osculating orbit · low point" />
      <LabReadout label="Orbital energy" value={`${orbit.energy < 0 ? "−" : "+"}${Math.abs(orbit.energy / 1e6).toFixed(3)}`} detail="km²/s² · negative = bound" />
    </>}
    insight={insight}
    notes={<><p>Earth is a fixed sphere, radius 6,371 km, with <code>μ = 3.986004418 × 10¹⁴ m³/s²</code>. Initial speed is supplied instantly at the chosen altitude. Angle is above local horizontal. Gravity follows <code>a = −μr/r³</code>; circular and escape speeds are <code>√(μ/r)</code> and <code>√(2μ/r)</code>. A negative energy is not sufficient for orbit if the path intersects the surface.</p><p>Optional rocket insertion replaces velocity with a tangential circular velocity at the first apogee at least 120 km high. Its extra Δv is shown separately; it is not included in the initial speed. This is an idealized maneuver, without thrust limits, fuel, staging or a launch guidance model. “Circular orbit” starts already at 300 km; “Launch → orbit” starts at the surface and adds the second impulse.</p><p>Adaptive fourth-order integration resolves ground contact and insertion events within each step. Orbit requires two observed revolutions after insertion (if any), a clear perigee, and negligible modeled density there. A bound wide ellipse may be unresolved within the ten-day / 100,000-step observation limit. Escape is verified at an outward distance of at least 8 Earth radii with non-negative energy. It means escape from an isolated Earth.</p><p>Atmosphere is optional: <code>ρ = 1.225 exp(−h/8500)</code> kg/m³; drag is <code>½ρCdAv²</code>, opposing motion. Mass, area and Cd are fixed. This qualitative atmosphere omits heating, ablation, breakup, lift, rotation, winds and changing Cd. The Moon, Sun, terrain and Earth oblateness are omitted. Object symbols are enlarged.</p><p><a href="https://science.nasa.gov/learn/basics-of-space-flight/chapter3-4/" target="_blank" rel="noreferrer">NASA · gravity & orbital mechanics</a><a href="https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/flight-to-orbit/" target="_blank" rel="noreferrer">NASA · flight to orbit</a><a href="https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/" target="_blank" rel="noreferrer">NASA · drag</a></p></>}
  />;
}
