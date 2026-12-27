import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ExternalLink, Globe2, LoaderCircle, Pause, Play, RefreshCw, SkipBack, SkipForward, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { LabCheck, LabReadout, LabSelect } from "./LabExperience";
import { AU_KM, epochHour, historyEpochs, historyFrame, solarSpatial, SOLAR_PLANETS, type DistanceScale, type PlanetEphemeris, type PlanetHistory, type SolarHistory, type SolarPlanetId, type SolarSnapshot, type SolarVector } from "./solar-system";
import { useSolarPlayback } from "./solar-playback";
import "./science-lab.css";
import "./solar-system.css";

const SolarSystemScene3D = lazy(() => import("./SolarSystemScene3D"));
const CACHE_KEY = "prompthon-solar-ephemeris-v2";
type Dataset = { snapshot: SolarSnapshot; history: SolarHistory };
function readDataset(): Dataset | null {
  try {
    const data = JSON.parse(localStorage.getItem(CACHE_KEY) || "null") as Dataset | null;
    if (!data || !Number.isFinite(Date.parse(data.history?.epoch)) || data.snapshot?.planets?.length !== 8 || data.history.planets?.length !== 8) return null;
    const epochs = historyEpochs(data.history.epoch);
    const vectorValid = (v: SolarVector) => [v.jd, v.x, v.y, v.z, v.vx, v.vy, v.vz].every(Number.isFinite);
    return data.history.startEpoch === epochs[0] && SOLAR_PLANETS.every((p) => data.snapshot.planets.some((v) => v.id === p.id && v.source === "NASA/JPL Horizons" && v.samples?.length === 181 && v.samples.every(vectorValid)) && data.history.planets.some((v) => v.id === p.id && v.epoch === data.history.epoch && v.samples?.length === 25 && v.samples.every((s, i) => vectorValid(s) && Math.abs(s.jd - (Date.parse(epochs[i]) / 86400_000 + 2440587.5)) < 1e-7))) ? data : null;
  } catch { return null; }
}
const utcLabel = (s: string) => `${s.slice(0, 10)} ${s.slice(11, 16)} UTC`;
const distance = (v: Pick<SolarVector, "x" | "y" | "z">) => Math.hypot(v.x, v.y, v.z);

export function SolarSystemLab() {
  const [dataset, setDataset] = useState<Dataset | null>(readDataset);
  const snapshot = dataset?.snapshot || null, history = dataset?.history || null;
  const [requestedEpoch, setRequestedEpoch] = useState(() => epochHour());
  const [requestId, setRequestId] = useState(0), [loading, setLoading] = useState(true), [loaded, setLoaded] = useState(0), [error, setError] = useState("");
  const [scale, setScale] = useState<DistanceScale>("log"), [inner, setInner] = useState(false), [orbits, setOrbits] = useState(true), [labels, setLabels] = useState(true);
  const [selected, setSelected] = useState<SolarPlanetId>("earth"), [notes, setNotes] = useState(false);
  const [guides, setGuides] = useState(true), [heightScale, setHeightScale] = useState(1);
  const playback = useSolarPlayback();
  useEffect(() => { if (history) playback.seek(1); }, [history, playback.seek]);
  const frame = useMemo(() => history ? historyFrame(history, playback.progress) : null, [history, playback.progress]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(""); setLoaded(0);
    (async () => {
      try {
        const planets: PlanetEphemeris[] = [], histories: PlanetHistory[] = [];
        const traceEpoch = `${requestedEpoch.slice(0, 10)}T00:00:00.000Z`;
        // Deliberately sequential: JPL's service allows one request at a time.
        for (const planet of SOLAR_PLANETS) {
          const response = await fetch(`/api/ephemeris/${planet.id}?epoch=${encodeURIComponent(traceEpoch)}`, { signal: controller.signal });
          if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("The ephemeris service is not available on this host. Use the local dev or preview server.");
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "Could not fetch JPL ephemeris.");
          if (data.id !== planet.id || data.epoch !== traceEpoch || data.samples?.length !== 181 || !data.samples.every((v: SolarVector) => [v.jd, v.x, v.y, v.z, v.vx, v.vy, v.vz].every(Number.isFinite))) throw new Error("Incomplete ephemeris received.");
          planets.push(data); if (!controller.signal.aborted) setLoaded(planets.length + histories.length);
          const historyResponse = await fetch(`/api/ephemeris-history/${planet.id}?epoch=${encodeURIComponent(requestedEpoch)}`, { signal: controller.signal });
          const hourly = await historyResponse.json();
          if (!historyResponse.ok) throw new Error(hourly.error || "Could not fill the 24-hour cache.");
          const epochs = historyEpochs(requestedEpoch);
          if (hourly.id !== planet.id || hourly.epoch !== requestedEpoch || hourly.startEpoch !== epochs[0] || hourly.samples?.length !== 25 || !hourly.samples.every((v: SolarVector, i: number) => Object.values(v).every(Number.isFinite) && Math.abs(v.jd - (Date.parse(epochs[i]) / 86400_000 + 2440587.5)) < 1e-7)) throw new Error("Hourly ephemeris has a gap; animation is not available for this response.");
          histories.push(hourly); if (!controller.signal.aborted) setLoaded(planets.length + histories.length);
        }
        const next: Dataset = { snapshot: { epoch: traceEpoch, planets }, history: { epoch: requestedEpoch, startEpoch: historyEpochs(requestedEpoch)[0], planets: histories } };
        if (!controller.signal.aborted) { setDataset(next); try { localStorage.setItem(CACHE_KEY, JSON.stringify(next)); } catch { /* Display still works without storage. */ } }
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load planetary positions."); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [requestedEpoch, requestId]);
  const planet = SOLAR_PLANETS.find((p) => p.id === selected)!, data = history?.planets.find((p) => p.id === selected), v = frame?.planets.find((p) => p.id === selected)?.vector, earth = frame?.planets.find((p) => p.id === "earth")?.vector;
  const spatial = v ? solarSpatial(v) : null;
  const refresh = (epoch: string) => { setRequestedEpoch(epoch); setRequestId((v) => v + 1); };
  const submitDate = (input: string) => {
    const date = new Date(`${input.length === 16 ? `${input}:00` : input}Z`);
    if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 2000 || date.getUTCFullYear() > 2035) { setError("Choose a UTC date from 2000 through 2035."); return; }
    refresh(epochHour(date));
  };
  const earthDistance = v && earth ? Math.hypot(v.x - earth.x, v.y - earth.y, v.z - earth.z) : null;
  return <main className="science-app solar-app">
    <header className="science-header"><div className="science-heading"><SidebarTrigger aria-label="Toggle application navigation" /><span className="science-icon"><Sun /></span><div><h1>Solar System Lab</h1><p>Explore real 3D orbits. Replay the past 24 hours.</p></div></div><div className="science-modes" aria-label="Distance scale"><button aria-pressed={scale === "linear"} onClick={() => setScale("linear")}>Linear distance</button><button aria-pressed={scale === "log"} onClick={() => setScale("log")}>Log distance</button></div></header>
    <div className="science-workspace">
      <div className="solar-date-bar"><div><span className="solar-source-badge"><i />NASA / JPL HORIZONS</span><span className="solar-epoch">{frame ? `${frame.epoch.slice(0, 10)} ${frame.epoch.slice(11, 19)} UTC` : "Fetching planetary positions…"}</span>{frame && <span className="solar-frame-type">{frame.interpolated ? "Interpolated frame" : "Hourly API sample"}</span>}</div><form onSubmit={(e) => { e.preventDefault(); submitDate(String(new FormData(e.currentTarget).get("epoch") || "")); }}><label htmlFor="solar-epoch">Window end · UTC</label><input key={`${requestedEpoch}-${requestId}`} id="solar-epoch" name="epoch" type="datetime-local" min="2000-01-01T00:00" max="2035-12-31T23:00" step="3600" defaultValue={requestedEpoch.slice(0, 16)} required /><Button type="submit" size="sm" variant="outline" disabled={loading}>Load date</Button><Button type="button" size="sm" onClick={() => refresh(epochHour())} disabled={loading}><RefreshCw size={12} />Refresh / Now</Button></form></div>
      {error && <div className="solar-error" role="alert"><span>{error} {history ? `Still showing the saved window ending ${utcLabel(history.epoch)}.` : "No positions are drawn until real data is available."}</span><button onClick={() => setRequestId((v) => v + 1)} disabled={loading}>Retry</button></div>}
      <div className="science-grid solar-grid">
        <section className="science-stage" aria-label="Solar system orbital map">
          <div className="science-scene-toolbar"><span><Globe2 size={13} />3D · heliocentric · J2000 XYZ</span><div className="science-view-tabs"><button aria-pressed={!inner} onClick={() => setInner(false)}>All planets</button><button aria-pressed={inner} onClick={() => setInner(true)}>Inner planets</button></div></div>
          <div className="science-viewport solar-viewport"><Suspense fallback={<div className="solar-loading">Loading 3D view…</div>}><SolarSystemScene3D snapshot={snapshot} history={history} positions={frame?.planets || []} scale={scale} inner={inner} orbits={orbits} labels={labels} guides={guides} heightScale={heightScale} selected={selected} onSelect={setSelected} /></Suspense>
            {loading && <div className={`solar-loading ${snapshot ? "has-snapshot" : ""}`} role="status"><LoaderCircle size={19} className="solar-spinner" /><b>Filling ephemeris cache</b><span>{Math.floor(loaded / 2)} / 8 planets · {SOLAR_PLANETS[Math.min(7, Math.floor(loaded / 2))].name}</span>{snapshot && <small>Previous cached window stays visible until all eight are ready.</small>}</div>}
          </div>
          <div className="solar-history-player" aria-label="Cached 24-hour animation">
            <div className="solar-history-transport"><div><Button size="icon-sm" aria-label={playback.playing ? "Pause cached animation" : "Play cached 24 hours"} disabled={!history} onClick={playback.toggle}>{playback.playing ? <Pause /> : <Play />}</Button><Button size="icon-sm" variant="outline" aria-label="Previous cached hour" disabled={!history} onClick={() => playback.seek((Math.ceil(playback.progress * 24 - 1e-8) - 1) / 24)}><SkipBack /></Button><Button size="icon-sm" variant="outline" aria-label="Next cached hour" disabled={!history} onClick={() => playback.seek((Math.floor(playback.progress * 24 + 1e-8) + 1) / 24)}><SkipForward /></Button></div><b>PAST 24 HOURS <span>{frame?.interpolated ? "Display interpolation" : "Hourly JPL samples"}</span></b><label>Speed<select aria-label="History playback speed" value={playback.rate} onChange={(e) => playback.setRate(Number(e.target.value))}>{[.25, .5, 1, 2, 4].map((r) => <option key={r} value={r}>{r}×</option>)}</select></label></div>
            <input aria-label="Cached history timeline" type="range" min="0" max="1440" step="1" disabled={!history} value={Math.round(playback.progress * 1440)} onChange={(e) => playback.seek(Number(e.target.value) / 1440)} />
            <div className="solar-history-times"><span>{history ? utcLabel(history.startEpoch) : "−24h"}</span><span>{history ? utcLabel(history.epoch) : "Window end"}</span></div>
            <div className="solar-history-options"><label><input type="checkbox" checked={playback.reverse} onChange={(e) => playback.setReverse(e.target.checked)} />Reverse</label><label><input type="checkbox" checked={playback.loop} onChange={(e) => playback.setLoop(e.target.checked)} />Loop</label><span>1× = 24h in 20s · cached playback</span></div>
          </div>
        </section>
        <aside className="science-settings" aria-label="Solar system parameters"><div className="science-panel-title"><span>PLANET EXPLORER</span><span className="science-live-pill">8 planets</span></div><div className="science-settings-scroll">
          <div className="solar-selection-title"><span style={{ background: planet.color }} /><div><h2>{planet.name}</h2><p>{v ? `${distance(v).toFixed(4)} AU from the Sun` : "Waiting for ephemeris"}</p></div><span className="solar-planet-number">0{SOLAR_PLANETS.indexOf(planet) + 1}</span></div>
          <div className="solar-planet-list" aria-label="Select planet">{SOLAR_PLANETS.map((p) => {
            const vector = frame?.planets.find((v) => v.id === p.id)?.vector;
            return <button key={p.id} aria-label={`Select ${p.name}`} aria-pressed={selected === p.id} onClick={() => { setSelected(p.id); if (SOLAR_PLANETS.indexOf(p) > 3) setInner(false); }}><i style={{ background: p.color }} /><span>{p.name}</span><b>{vector ? `${distance(vector).toFixed(3)} AU` : "—"}</b></button>;
          })}</div>
          <div className="solar-section"><h3>3D DISPLAY</h3><p>{scale === "log" ? "Log view compresses the full 3D distance from the Sun. XYZ direction and orbital inclination are preserved at true height scale." : "Linear view uses proportional XYZ distances. The inner planets cluster near the Sun at this scale."}</p><div className="solar-formula">{scale === "log" ? "r′ = log₁₀(1 + r / 0.1 AU)" : "r′ = r · equal AU, equal distances"}</div><LabCheck label="Orbit traces" checked={orbits} onChange={setOrbits} /><LabCheck label="Planet names" checked={labels} onChange={setLabels} /><LabCheck label="Ecliptic plane & XYZ axes" checked={guides} onChange={setGuides} /><LabSelect label="Orbital height display" value={String(heightScale)} onChange={(v) => setHeightScale(Number(v))}><option value="1">1× · true heights</option><option value="5">5× · exaggerated Z</option><option value="20">20× · exaggerated Z</option></LabSelect><p>Height exaggeration affects the view only. Coordinates, distances and inclination readouts keep their actual values.</p></div>
          <div className="solar-section"><h3>POSITION · AU</h3><div className="solar-coordinates">{(["x", "y", "z"] as const).map((axis) => <span key={axis}>{axis.toUpperCase()}<b>{v ? v[axis].toFixed(6) : "—"}</b></span>)}</div><h3>VELOCITY · KM/S</h3><div className="solar-coordinates">{(["vx", "vy", "vz"] as const).map((axis) => <span key={axis}>{axis.toUpperCase()}<b>{v ? (v[axis] * AU_KM / 86400).toFixed(5) : "—"}</b></span>)}<span>Ecliptic longitude<b>{spatial ? `${spatial.longitude.toFixed(3)}°` : "—"}</b></span><span>Ecliptic latitude<b>{spatial ? `${spatial.latitude.toFixed(4)}°` : "—"}</b></span><span>Orbital plane inclination<b>{spatial?.inclination != null ? `${spatial.inclination.toFixed(4)}°` : "—"}</b></span></div><p>Full XYZ position and velocity relative to the Sun. Inclination is the instantaneous angular-momentum plane relative to the J2000 ecliptic. {frame?.interpolated ? "This frame is interpolated between cached hourly JPL samples." : "This frame is an hourly JPL sample."}</p></div>
          <div className="solar-cache-info"><b>24-HOUR DATA CACHE</b><p>{history ? `25 hourly samples × 8 planets · ${utcLabel(history.startEpoch)} → ${utcLabel(history.epoch)}` : "Waiting for a complete hourly history."}</p>{history && <p>{history.planets.every((p) => p.filledHours === 0) ? "Cache complete · no missing hours to fetch." : `Latest refresh filled ${history.planets.reduce((n, p) => n + p.filledHours, 0)} missing planet-hour samples.`} Playback and camera movement make no API calls.</p>}</div>
          <div className="solar-provenance"><span>EPHEMERIS SOURCE</span><b>NASA/JPL Horizons</b><p>Planet centers relative to the Sun.<br />Geometric vectors · AU and AU/day.<br />{data ? `API v${data.version} · target ${data.target}` : "No ephemeris loaded yet."}</p>{data && <p>Fetched {utcLabel(data.fetchedAt)}</p>}<a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">About Horizons <ExternalLink size={10} /></a></div>
        </div></aside>
      </div>
      <section className="science-readouts" aria-label="Selected planet readouts">
        <LabReadout label={`${planet.name} · Sun distance`} value={v ? `${distance(v).toFixed(3)} AU` : "—"} detail={v ? `${(distance(v) * AU_KM / 1e6).toFixed(2)} million km · 3D distance` : "Awaiting JPL data"} accent />
        <LabReadout label="Distance from Earth" value={earthDistance !== null ? `${earthDistance.toFixed(3)} AU` : "—"} detail={selected === "earth" ? "Earth is the selected planet" : "Same epoch · geometric distance"} />
        <LabReadout label="Heliocentric speed" value={v ? `${(Math.hypot(v.vx, v.vy, v.vz) * AU_KM / 86400).toFixed(2)} km/s` : "—"} detail="From JPL velocity components" />
        <LabReadout label="Ecliptic height · Z" value={v ? `${v.z.toFixed(4)} AU` : "—"} detail="Above / below the J2000 ecliptic" />
        <LabReadout label="Frame time · UTC" value={frame ? frame.epoch.slice(11, 19) : "Not loaded"} detail={frame ? `${frame.epoch.slice(0, 10)} · ${frame.interpolated ? "interpolated" : "JPL hourly sample"}` : "Awaiting complete hourly data"} />
      </section>
      <div className="science-insight"><Sun size={16} /><div>Drag to explore all three dimensions. Play the cached day to compare positions; real planetary motion over 24 hours is subtle, especially for outer planets. Refresh fills missing hours, and animation interpolates only between complete hourly samples.</div><button aria-expanded={notes} onClick={() => setNotes(!notes)}>Data & references</button></div>
      {notes && <section className="science-notes"><p>Hourly XYZ positions and velocities come from NASA/JPL Horizons for planet centers 199–899, relative to the Sun (500@10), in the J2000 ecliptic frame. A complete 24-hour window contains 25 inclusive hourly samples per planet. Requests use an explicit list of missing UTC hours; existing samples are reused. The server persists up to 1,000 hourly samples per planet and refreshes cache entries after 30 days. Requests are globally serialized. There is no background polling.</p><p>Animation performs linear display interpolation of XYZ and velocity between adjacent hourly samples; it does not run an orbital simulation or alter cached data. Hourly frames and interpolated frames are labeled separately. Scrubbing, changing camera or scales, and replaying a loaded window make no API calls. On failure, a previous complete window remains available with its date. An incomplete window is never animated.</p><p>Full-orbit guides are 181 API samples spanning approximately one nominal orbital period for each planet, fetched and cached once per UTC date. Their start time is midnight on the selected window-end date, not the animation frame time. The separate hourly history supplies every moving planet position. Guide periods only choose API sampling windows; they do not calculate positions.</p><p>The WebGL scene renders full XYZ positions and orbit paths. At 1× height, the log transform <code>r′ = log₁₀(1 + r / 0.1 AU)</code> scales all three components equally, preserving direction and inclination. Linear view preserves proportional distances. Optional Z-height exaggeration is visibly labeled and applied consistently to positions and paths; numeric readouts stay unmodified. Planet sizes and Saturn’s decorative ring orientation are schematic. Camera orbit, pan and zoom change only the viewpoint.</p><p>These are geometric ephemerides, without observer light-time correction, not direct live measurements. Date range: 2000–2035. The source card shows the actual API signature and fetch time. No guessed data is substituted when the API is unavailable.</p><p><a href="https://ssd-api.jpl.nasa.gov/doc/horizons.html" target="_blank" rel="noreferrer">JPL · API documentation</a><a href="https://ssd.jpl.nasa.gov/horizons/manual.html" target="_blank" rel="noreferrer">JPL · vectors & time</a><a href="https://threejs.org/docs/pages/OrbitControls.html" target="_blank" rel="noreferrer">Three.js · 3D camera controls</a></p></section>}
    </div>
  </main>;
}
