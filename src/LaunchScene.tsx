import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { EARTH, LAUNCH_COLORS, LAUNCH_OUTCOMES, type LaunchConfig, type LaunchFrame, type LaunchRun } from "./launch-physics";

type Props = { config: LaunchConfig; run: LaunchRun; index: number; profile: boolean; prediction: boolean; zoom: number; onZoom: (v: number) => void; onVelocity: (speed: number, angle: number) => void };
export function LaunchScene({ config, run, index, profile, prediction, zoom, onZoom, onVelocity }: Props) {
  const svg = useRef<SVGSVGElement>(null), dragging = useRef(false), id = useId().replace(/:/g, "");
  const [size, setSize] = useState({ w: 800, h: 500 });
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    observer.observe(svg.current!); return () => observer.disconnect();
  }, []);
  const { w, h } = size, frame = run.frames[index], end = run.frames.length - 1, finish = Math.max(.001, run.frames[end].t);
  const bounds = useMemo(() => {
    let minX = -EARTH.radius * 1.15, maxX = EARTH.radius * 1.15, minY = minX, maxY = maxX;
    for (const f of run.frames) { minX = Math.min(minX, f.x); maxX = Math.max(maxX, f.x); minY = Math.min(minY, f.y); maxY = Math.max(maxY, f.y); }
    return { minX, maxX, minY, maxY };
  }, [run]);
  const scale = Math.min((w - 110) / (bounds.maxX - bounds.minX), (h - 150) / (bounds.maxY - bounds.minY)) * zoom;
  // Zoom toward the launch site so short cannon trajectories can be inspected.
  const centerY = (bounds.maxY + bounds.minY) / 2 + (1 - 1 / zoom) * (EARTH.radius - (bounds.maxY + bounds.minY) / 2);
  const cx = w / 2 - (bounds.maxX + bounds.minX) / 2 * scale / zoom, cy = (h + 20) / 2 + centerY * scale;
  const project = (f: { x: number; y: number }) => ({ x: cx + f.x * scale, y: cy - f.y * scale });
  const maxAltitude = Math.max(1, run.maxAltitude * 1.1), timeUnit = finish >= 3600 ? 3600 : finish >= 120 ? 60 : 1, timeSuffix = timeUnit === 3600 ? "h" : timeUnit === 60 ? "m" : "s";
  const chart = (f: LaunchFrame) => ({ x: 65 + f.t / finish * (w - 105), y: h - 66 - f.altitude / maxAltitude * (h - 150) });
  const position = profile ? chart : project;
  const path = (last: number) => {
    const points = [], stride = Math.max(1, Math.ceil(last / 1800));
    for (let i = 0; i < last; i += stride) { const p = position(run.frames[i]); points.push(`${p.x},${p.y}`); }
    const p = position(run.frames[last]); points.push(`${p.x},${p.y}`); return points.join(" ");
  };
  const start = project(run.frames[0]), current = position(frame), earthR = EARTH.radius * scale;
  const color = LAUNCH_COLORS[run.outcome], angle = config.angle * Math.PI / 180, vectorLength = 45 + config.speed * 4;
  const tip = { x: start.x + Math.cos(angle) * vectorLength, y: start.y - Math.sin(angle) * vectorLength };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (!dragging.current || !svg.current) return;
    const matrix = svg.current.getScreenCTM()?.inverse(); if (!matrix) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix), dx = Math.max(0, pt.x - start.x), dy = Math.max(0, start.y - pt.y);
    onVelocity(Math.round(Math.min(16, Math.max(0, (Math.hypot(dx, dy) - 45) / 4)) * 100) / 100, Math.round(Math.atan2(dy, dx) * 180 / Math.PI));
  };
  const burn = run.burn && position({ ...frame, ...run.burn });
  return <>
    <svg ref={svg} viewBox={`0 0 ${w} ${h}`} className="meteor-sandbox launch-scene" role="group" aria-label={profile ? "Launch altitude over time" : "Earth launch trajectory. Orange handle adjusts launch speed and elevation."} onPointerMove={move} onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }} onLostPointerCapture={() => { dragging.current = false; }}>
      <defs>
        <radialGradient id={`${id}earth`} cx="28%" cy="25%"><stop stopColor="#3979a1" /><stop offset="1" stopColor="#143651" /></radialGradient>
        <clipPath id={`${id}clip`}><circle cx={cx} cy={cy} r={earthR} /></clipPath>
        <marker id={`${id}arrow`} markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="none" stroke="#ffa76d" /></marker>
      </defs>
      <rect width={w} height={h} fill="#0b1726" />
      {Array.from({ length: 75 }, (_, i) => <circle key={i} cx={(Math.sin(i * 17.3) + 1) / 2 * w} cy={(Math.cos(i * 21.7) + 1) / 2 * h} r={i % 7 ? .6 : 1.2} fill="#c7dbeb" opacity={i % 7 ? .18 : .35} />)}
      <text x="22" y="28" fill="#c7d7e5" fontSize="10" fontWeight="650" letterSpacing="1.5">{w < 560 ? profile ? "ALTITUDE" : "OUTWARD LAUNCH" : profile ? "HOW HIGH, FOR HOW LONG?" : "FALL BACK, ORBIT, OR ESCAPE?"}</text>
      <text x="22" y="47" fill="#7f98ac" fontSize="10">{profile ? "Altitude above Earth’s surface · km" : w < 560 ? "0° = horizon · 90° = straight up" : "Launch from Earth · angle measured above the local horizon"}</text>
      {profile ? <g>
        {[0, 1, 2, 3, 4].map((i) => <g key={i}><line x1="65" x2={w - 40} y1={h - 66 - i / 4 * (h - 150)} y2={h - 66 - i / 4 * (h - 150)} stroke="#a3bdd522" /><text x="54" y={h - 62 - i / 4 * (h - 150)} fill="#8ba4b9" textAnchor="end" fontSize="9">{Math.round(maxAltitude * i / 4000).toLocaleString()}</text><text x={65 + i / 4 * (w - 105)} y={h - 44} fill="#8ba4b9" textAnchor="middle" fontSize="9">{(finish * i / 4 / timeUnit).toFixed(timeUnit === 1 ? 0 : 1)}{timeSuffix}</text></g>)}
      </g> : <g pointerEvents="none">
        <line x1={cx} x2={cx} y1="65" y2={h - 45} stroke="#6e93ad15" /><line x1="20" x2={w - 20} y1={cy} y2={cy} stroke="#6e93ad15" />
        {config.atmosphere && <circle cx={cx} cy={cy} r={earthR + 3} fill="none" stroke="#78c0ed55" strokeWidth="5" />}
        <circle cx={cx} cy={cy} r={earthR} fill={`url(#${id}earth)`} stroke="#79b7ce80" />
        <g clipPath={`url(#${id}clip)`}><g transform={`translate(${cx} ${cy}) scale(${earthR})`} fill="#548a83" opacity=".85">
          <path d="M-.9 -.35 L-.65 -.68 L-.28 -.64 L-.12 -.4 L-.4 -.12 L-.35 .12 L-.5 .05 L-.62 -.18 Z M-.35 .12 L-.05 .22 L-.12 .5 L-.35 .78 L-.44 .38 Z M.12 -.78 L.55 -.75 L.95 -.3 L.62 -.05 L.46 -.18 L.2 .05 L.48 .25 L.23 .69 L.04 .33 L.13 .05 L-.06 -.16 L.2 -.38 Z M.62 .42 L.93 .4 L.97 .64 L.66 .7 Z" />
          {[-.5, 0, .5].map((i) => <ellipse key={i} cx="0" cy={i} rx={Math.sqrt(1 - i * i)} ry=".12" fill="none" stroke="#a6d1d4" strokeWidth=".004" opacity=".35" />)}
        </g></g>
        {earthR > 32 && earthR < h && <text x={cx} y={cy + earthR * .55} fill="#b2d6e4" fontSize="10" letterSpacing="3" textAnchor="middle">EARTH</text>}
        <line x1={start.x - 35} x2={start.x + 110} y1={start.y} y2={start.y} stroke="#acbec655" strokeDasharray="3 4" />
        <path d={`M${start.x + 30} ${start.y} A30 30 0 0 0 ${start.x + 30 * Math.cos(angle)} ${start.y - 30 * Math.sin(angle)}`} fill="none" stroke="#f9b27e88" />
        <text x={start.x + 40} y={start.y + 16} fontSize="9" fill="#92a7b7">{config.angle}° above horizon</text>
        <circle cx={start.x} cy={start.y} r="4" fill="#ffb27d" /><text x={start.x - 11} y={start.y - 14} textAnchor="end" fill="#a6bdca" fontSize="9">{config.altitude === 0 ? "Launch site" : `Start · ${config.altitude} km`}</text>
      </g>}
      {prediction && <polyline points={path(end)} stroke={color} opacity=".38" strokeDasharray="4 6" fill="none" strokeWidth="1.5" />}
      <polyline points={path(index)} stroke={color} fill="none" strokeWidth="2.2" strokeLinejoin="round" />
      {burn && run.burn && (prediction || frame.t >= run.burn.t) && <g><circle cx={burn.x} cy={burn.y} r="7" fill="#0b1726" stroke="#7cddba" strokeDasharray={frame.t < run.burn.t ? "3 3" : undefined} /><text x={burn.x + (burn.x > w * .65 ? -12 : 12)} textAnchor={burn.x > w * .65 ? "end" : "start"} y={burn.y - 12} fill="#93d9c2" fontSize="9">{w >= 600 && `${frame.t < run.burn.t ? "Planned insertion" : "Insertion burn"} · `}Δv {(run.burn.deltaV / 1000).toFixed(2)} km/s</text></g>}
      {!profile && <>
        <line x1={start.x} y1={start.y} x2={tip.x} y2={tip.y} stroke="#ffa76d" strokeWidth="1.5" markerEnd={`url(#${id}arrow)`} />
        <g role="slider" tabIndex={0} aria-label="Launch velocity handle" aria-valuemin={0} aria-valuemax={16} aria-valuenow={config.speed} aria-valuetext={`${config.speed.toFixed(2)} km/s, ${config.angle} degrees above horizon`} data-control="velocity" style={{ cursor: "crosshair" }} onPointerDown={(e) => { e.preventDefault(); dragging.current = true; svg.current?.setPointerCapture(e.pointerId); }} onKeyDown={(e) => {
          if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
          e.preventDefault(); onVelocity(Math.max(0, Math.min(16, config.speed + (e.key === "ArrowUp" ? .1 : e.key === "ArrowDown" ? -.1 : 0))), Math.max(0, Math.min(90, config.angle + (e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0))));
        }}><circle cx={tip.x} cy={tip.y} r="17" fill="transparent" /><circle cx={tip.x} cy={tip.y} r="5" fill="#152639" stroke="#ffb078" strokeWidth="2" /></g>
      </>}
      <g transform={`translate(${current.x} ${current.y}) rotate(${profile ? 0 : -Math.atan2(frame.vy, frame.vx) * 180 / Math.PI})`}>
        <circle r="15" fill={color} opacity=".08" />
        {config.body === "rocket" ? <><path d="M-10 -4 L6 -4 L12 0 L6 4 L-10 4 Z" fill="#e1ecf4" stroke={color} /><path d="M-7 -4 L-12 -9 L-12 -3 M-7 4 L-12 9 L-12 3" fill={color} /><circle cx="4" r="2" fill="#3a7599" /></> : config.body === "shell" ? <circle r="5" fill="#b5c4d0" stroke="#f5e4cd" /> : <rect x="-5" y="-5" width="10" height="10" rx="2" fill="#b9cfde" stroke={color} />}
      </g>
      {index === end && run.outcome === "impact" && <circle cx={current.x} cy={current.y} r="14" stroke="#ffb078" fill="none" strokeDasharray="3 3" />}
      <text x="22" y={h - 29} fill="#8ba1b4" fontSize="9">{config.atmosphere ? "Gravity + air drag" : "Vacuum · gravity only"} · {config.circularize && config.body === "rocket" ? "apogee insertion on" : "unpowered coast"}</text>
      <text x="22" y={h - 13} fill="#627e94" fontSize="9">{profile ? "Time and altitude are linear." : w < 560 ? "One distance scale · object enlarged" : "Earth / trajectory share one distance scale · object enlarged · drag orange handle"}</text>
      <g transform={`translate(${w - 165} 17)`}><rect width="148" height="29" rx="5" fill="#14293a" stroke={`${color}44`} /><text x="74" y="19" fontSize="10" textAnchor="middle" fill={color}>{index === end ? "Result" : "Prediction"} · {LAUNCH_OUTCOMES[run.outcome]}</text></g>
    </svg>
    {!profile && <div className="meteor-view-controls"><button aria-label="Zoom out" onClick={() => onZoom(Math.max(.25, zoom / 1.5))}>−</button><button onClick={() => onZoom(1)}>Fit trajectory</button><button onClick={() => onZoom(zoom === 1 ? Math.min(120, Math.max(3, 200_000 / Math.max(1000, run.maxAltitude))) : 1)}>Launch site</button><button aria-label="Zoom in" onClick={() => onZoom(Math.min(120, zoom * 1.5))}>+</button></div>}
  </>;
}
