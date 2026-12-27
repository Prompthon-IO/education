import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { displayRadius, projectSolar3D, SOLAR_PLANETS, type DistanceScale, type SolarHistory, type SolarPlanetId, type SolarSnapshot, type SolarVector } from "./solar-system";

type Position = { id: SolarPlanetId; vector: SolarVector };
type Props = {
  snapshot: SolarSnapshot | null; history: SolarHistory | null; positions: Position[];
  scale: DistanceScale; inner: boolean; orbits: boolean; labels: boolean; guides: boolean; heightScale: number;
  selected: SolarPlanetId; onSelect: (id: SolarPlanetId) => void;
};
type View = "perspective" | "top" | "side";
type Runtime = { update: (p: Props) => void; positions: (p: Position[]) => void; view: (v: View) => void; zoom: (factor: number) => void; dispose: () => void };
type Marker = { id: SolarPlanetId; object: THREE.Group; mesh: THREE.Mesh; radius: number; label: HTMLButtonElement };

function createScene(host: HTMLDivElement, initial: Props, status: (text: string) => void): Runtime {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor("#0b1726");
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute("aria-label", "3D solar system. Drag to rotate, scroll to zoom, right-drag to pan. Arrow keys rotate, plus and minus zoom, Home resets.");
  host.appendChild(renderer.domElement);
  const labelLayer = document.createElement("div"); labelLayer.className = "solar-three-label-layer"; host.appendChild(labelLayer);
  const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
  const camera = new THREE.PerspectiveCamera(42, 1, .02, 500); camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false; controls.minDistance = .8; controls.maxDistance = 240; controls.minPolarAngle = .001; controls.maxPolarAngle = Math.PI - .001;
  controls.zoomSpeed = .8; controls.rotateSpeed = .65;
  scene.add(new THREE.AmbientLight("#c7dbef", 1.2));
  const light = new THREE.PointLight("#fff0d3", 2.8, 0, 0); scene.add(light);
  const starVertices = Array.from({ length: 600 }, (_, i) => {
    const z = Math.sin(i * 12.173), angle = i * 2.39996, r = 100;
    return [r * Math.sqrt(1 - z * z) * Math.cos(angle), r * Math.sqrt(1 - z * z) * Math.sin(angle), r * z];
  }).flat();
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(starVertices, 3)), new THREE.PointsMaterial({ color: "#b9cddd", size: .16, transparent: true, opacity: .55 })); scene.add(stars);
  let props = initial, markers: Marker[] = [], width = 800, height = 500, disposed = false, baseDistance = 35;
  let guideLine: THREE.Line | null = null;
  let fixedLabels: { element: HTMLDivElement; point: THREE.Vector3 }[] = [];
  const fitDistance = () => 12 / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.max(1, 1 / camera.aspect);
  const project = (vector: Pick<SolarVector, "x" | "y" | "z">) => {
    const p = projectSolar3D(vector, props.scale), k = 10 / displayRadius(props.inner ? 1.8 : 32, props.scale);
    return new THREE.Vector3(p.x * k, p.y * k, p.z * k * props.heightScale);
  };
  const clean = (object: THREE.Object3D) => object.traverse((o) => {
    const item = o as THREE.Mesh;
    item.geometry?.dispose();
    if (item.material) for (const material of Array.isArray(item.material) ? item.material : [item.material]) material.dispose();
  });
  const line = (points: THREE.Vector3[], color: string, opacity: number) => {
    const object = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); root.add(object); return object;
  };
  const fixedLabel = (text: string, point: THREE.Vector3, className = "") => {
    const element = document.createElement("div"); element.className = `solar-three-reference ${className}`; element.textContent = text; labelLayer.appendChild(element); fixedLabels.push({ element, point });
  };
  const screen = (point: THREE.Vector3) => { const v = point.clone().project(camera); return { x: (v.x + 1) * width / 2, y: (1 - v.y) * height / 2, visible: v.z >= -1 && v.z <= 1 }; };
  const render = () => {
    if (disposed) return;
    camera.updateMatrixWorld(); renderer.render(scene, camera);
    const occupied: { x: number; y: number; w: number; h: number }[] = [];
    for (const label of fixedLabels) {
      const p = screen(label.point); label.element.style.display = p.visible ? "" : "none";
      label.element.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
    }
    const projected = markers.map((m) => ({ m, pt: screen(m.object.position) }));
    const obstacles = projected.map(({ pt }) => ({ x: pt.x - 11, y: pt.y - 11, w: 22, h: 22 }));
    for (const { m, pt } of projected.sort((a, b) => Number(b.m.id === props.selected) - Number(a.m.id === props.selected))) {
      m.label.hidden = true;
      if (!props.labels || !pt.visible || pt.x < 0 || pt.x > width || pt.y < 45 || pt.y > height - 65) continue;
      const textWidth = m.label.textContent!.length * 6.3 + 10;
      for (const dy of [0, -21, 21, -42, 42, -63, 63]) {
        let placed = false;
        for (const direction of [1, -1]) {
          const x = pt.x + direction * 15 - (direction < 0 ? textWidth : 0), y = pt.y + dy - 8;
          const box = { x, y, w: textWidth, h: 17 };
          if (x < 6 || x + box.w > width - 6 || y < 65 || y + box.h > height - 75 || [...occupied, ...obstacles].some((b) => box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y)) continue;
          m.label.hidden = false; m.label.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; occupied.push(box); placed = true; break;
        }
        if (placed) break;
      }
    }
    const offset = camera.position.clone().sub(controls.target), r = offset.length();
    status(`Az ${THREE.MathUtils.radToDeg(Math.atan2(offset.x, -offset.y)).toFixed(0)}° · El ${THREE.MathUtils.radToDeg(Math.asin(offset.z / r)).toFixed(0)}° · ${(baseDistance / r).toFixed(2)}×`);
  };
  const movePositions = (positions: Position[]) => {
    for (const marker of markers) {
      const current = positions.find((p) => p.id === marker.id); if (current) marker.object.position.copy(project(current.vector));
    }
    const selected = markers.find((m) => m.id === props.selected);
    if (guideLine && selected) {
      const p = selected.object.position;
      guideLine.geometry.dispose(); guideLine.geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(p.x, p.y, 0), p.clone()]); guideLine.computeLineDistances();
    }
    render();
  };
  const update = (next: Props) => {
    props = next; clean(root); root.clear(); labelLayer.replaceChildren(); markers = []; fixedLabels = []; guideLine = null;
    const sphere = (r: number, color: string, luminous = false) => new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), luminous ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshStandardMaterial({ color, roughness: .88, metalness: 0 }));
    const sun = sphere(props.scale === "linear" && !props.inner ? .10 : .28, "#ffd589", true); root.add(sun); fixedLabel("Sun", new THREE.Vector3(0, 0, -.42), "solar-three-sun-label");
    if (props.guides) {
      root.add(new THREE.Mesh(new THREE.CircleGeometry(10, 96), new THREE.MeshBasicMaterial({ color: "#668ea5", transparent: true, opacity: .035, side: THREE.DoubleSide, depthWrite: false })));
      const rings = props.inner ? [.25, .5, 1, 1.5] : props.scale === "log" ? [.1, 1, 10, 30] : [5, 10, 20, 30];
      for (const r of rings) {
        const points = Array.from({ length: 129 }, (_, i) => project({ x: r * Math.cos(i * Math.PI / 64), y: r * Math.sin(i * Math.PI / 64), z: 0 }));
        line(points, "#7d9caf", .16); fixedLabel(`${r} AU`, points[0]);
      }
      for (const [axis, color, point] of [["X", "#b77974", new THREE.Vector3(11, 0, 0)], ["Y", "#6baf97", new THREE.Vector3(0, 11, 0)], ["Z", "#8b9fd3", new THREE.Vector3(0, 0, 4)]] as const) {
        root.add(new THREE.ArrowHelper(point.clone().normalize(), new THREE.Vector3(), point.length(), color, .22, .12)); fixedLabel(`+${axis}`, point);
      }
      guideLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: "#b9cedc", transparent: true, opacity: .45, dashSize: .15, gapSize: .12, depthWrite: false })); root.add(guideLine);
    }
    const visible = props.inner ? SOLAR_PLANETS.slice(0, 4) : SOLAR_PLANETS;
    for (const planet of visible) {
      const data = props.snapshot?.planets.find((p) => p.id === planet.id); if (!data) continue;
      if (props.orbits) line(data.samples.map(project), planet.color, planet.id === props.selected ? .8 : .3);
      const past = props.history?.planets.find((p) => p.id === planet.id);
      if (past && props.orbits) line(past.samples.map(project), planet.color, .95);
      const r = props.scale === "linear" && !props.inner && SOLAR_PLANETS.indexOf(planet) < 4 ? .055 : planet.radius * .035;
      const object = new THREE.Group(), mesh = sphere(r, planet.color); mesh.userData.planet = planet.id; object.add(mesh);
      if (planet.id === "saturn") {
        const ring = new THREE.Mesh(new THREE.RingGeometry(r * 1.35, r * 2, 64), new THREE.MeshStandardMaterial({ color: planet.color, transparent: true, opacity: .65, side: THREE.DoubleSide, roughness: 1 })); ring.rotation.x = .4; object.add(ring);
      }
      if (planet.id === props.selected) object.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.6, 24, 16), new THREE.MeshBasicMaterial({ color: planet.color, transparent: true, opacity: .13, depthWrite: false })));
      const label = document.createElement("button"); label.type = "button"; label.className = `solar-three-planet-label ${planet.id === props.selected ? "is-selected" : ""}`; label.textContent = planet.name; label.setAttribute("aria-label", `Select ${planet.name} on 3D map`); label.setAttribute("aria-pressed", String(planet.id === props.selected)); label.onclick = () => props.onSelect(planet.id); labelLayer.appendChild(label);
      root.add(object); markers.push({ id: planet.id, object, mesh, radius: r, label });
    }
    movePositions(props.positions);
  };
  const view = (mode: View) => {
    baseDistance = fitDistance(); controls.target.set(0, 0, 0);
    camera.position.copy(mode === "top" ? new THREE.Vector3(0, -.001, 1) : mode === "side" ? new THREE.Vector3(0, -1, .002) : new THREE.Vector3(.55, -.8, .68)).normalize().multiplyScalar(baseDistance);
    controls.update(); render();
  };
  const zoom = (factor: number) => { camera.position.sub(controls.target).multiplyScalar(factor).clampLength(controls.minDistance, controls.maxDistance).add(controls.target); controls.update(); render(); };
  const onKey = (e: KeyboardEvent) => {
    if (["+", "=", "-", "Home"].includes(e.key)) { e.preventDefault(); if (e.key === "Home") view("perspective"); else zoom(e.key === "-" ? 1.2 : 1 / 1.2); return; }
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault(); const offset = camera.position.clone().sub(controls.target), spherical = new THREE.Spherical().setFromVector3(offset.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(camera.up, new THREE.Vector3(0, 1, 0))));
    spherical.theta += e.key === "ArrowLeft" ? -.12 : e.key === "ArrowRight" ? .12 : 0;
    spherical.phi = Math.max(.001, Math.min(Math.PI - .001, spherical.phi + (e.key === "ArrowUp" ? -.12 : e.key === "ArrowDown" ? .12 : 0)));
    offset.setFromSpherical(spherical).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), camera.up)); camera.position.copy(controls.target).add(offset); controls.update(); render();
  };
  let pointerStart = { x: 0, y: 0 };
  const down = (e: PointerEvent) => { pointerStart = { x: e.clientX, y: e.clientY }; };
  const up = (e: PointerEvent) => {
    if (e.button !== 0 || Math.hypot(e.clientX - pointerStart.x, e.clientY - pointerStart.y) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1), camera);
    const hit = ray.intersectObjects(markers.map((m) => m.mesh))[0]; if (hit) props.onSelect(hit.object.userData.planet);
  };
  controls.addEventListener("change", render); renderer.domElement.addEventListener("keydown", onKey); renderer.domElement.addEventListener("pointerdown", down); renderer.domElement.addEventListener("pointerup", up);
  const resize = new ResizeObserver(([e]) => {
    width = Math.max(1, e.contentRect.width); height = Math.max(1, e.contentRect.height); camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height);
    const fit = fitDistance(); camera.position.sub(controls.target).multiplyScalar(fit / baseDistance).add(controls.target); baseDistance = fit; controls.update(); render();
  }); resize.observe(host);
  update(initial); view("perspective");
  return { update, positions: movePositions, view, zoom, dispose: () => {
    disposed = true; resize.disconnect(); controls.removeEventListener("change", render); controls.dispose(); renderer.domElement.removeEventListener("keydown", onKey); renderer.domElement.removeEventListener("pointerdown", down); renderer.domElement.removeEventListener("pointerup", up);
    clean(scene); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); labelLayer.remove();
  } };
}

export default function SolarSystemScene3D(props: Props) {
  const host = useRef<HTMLDivElement>(null), runtime = useRef<Runtime | null>(null), latest = useRef(props);
  const [error, setError] = useState(""), [cameraStatus, setCameraStatus] = useState("");
  useEffect(() => { latest.current = props; });
  useEffect(() => {
    try { runtime.current = createScene(host.current!, latest.current, setCameraStatus); } catch { setError("The 3D view needs WebGL 2. Please enable hardware acceleration or use a browser with WebGL 2 support."); }
    return () => { runtime.current?.dispose(); runtime.current = null; };
  }, []);
  useEffect(() => { runtime.current?.update(latest.current); }, [props.snapshot, props.history, props.scale, props.inner, props.orbits, props.labels, props.guides, props.heightScale, props.selected]);
  useEffect(() => { runtime.current?.positions(props.positions); }, [props.positions]);
  return <div className="solar-three-scene">
    <div ref={host} className="solar-three-host" />
    <div className="solar-three-heading"><b>{props.inner ? "THE INNER SOLAR SYSTEM" : "OUR SOLAR SYSTEM"} <span>3D</span></b><p>Drag to orbit · scroll to zoom · right-drag to pan</p></div>
    <div className="solar-three-caption"><span>{props.heightScale === 1 ? "True orbital heights" : `Heights exaggerated ${props.heightScale}×`} · {props.scale === "log" ? "3D log radial scale" : "linear distance"}</span><small>XYZ from JPL · planet sizes / rings schematic</small></div>
    <div className="solar-camera-tools" aria-label="3D camera controls"><div><button onClick={() => runtime.current?.view("perspective")}>3D view</button><button onClick={() => runtime.current?.view("top")}>Top</button><button onClick={() => runtime.current?.view("side")}>Side</button><button aria-label="Zoom out 3D view" onClick={() => runtime.current?.zoom(1.25)}>−</button><button aria-label="Zoom in 3D view" onClick={() => runtime.current?.zoom(.8)}>+</button></div><output aria-label="Camera orientation">{cameraStatus}</output></div>
    {error && <div className="solar-loading" role="alert">{error}</div>}
  </div>;
}
