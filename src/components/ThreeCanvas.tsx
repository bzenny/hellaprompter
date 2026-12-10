import React from "react";
import * as THREE from "three";
import type { LintReport, LintSeverity } from "../core/linter.ts";
import type { StudioAsset } from "../core/types.ts";
import { buildSceneGraph, type EditorSectionKey, type SceneNode } from "./sceneGraph.ts";

interface ThreeCanvasProps {
  asset: StudioAsset;
  lintReport: LintReport;
  theme: "dark" | "light";
  isRunning?: boolean;
  onFocusSection: (section: EditorSectionKey) => void;
}

const HEALTH_HEX: Record<LintSeverity, number> = {
  pass: 0x34d399,
  warn: 0xfbbf24,
  error: 0xf87171,
};

const KIND_HEX: Record<SceneNode["kind"], number> = {
  context: 0x60a5fa,
  core: 0xa78bfa,
  stage: 0xf472b6,
  eval: 0x34d399,
};

export const ThreeCanvas: React.FC<ThreeCanvasProps> = ({
  asset,
  lintReport,
  theme,
  isRunning = false,
  onFocusSection,
}) => {
  const mountRef = React.useRef<HTMLDivElement | null>(null);
  const [hoveredNode, setHoveredNode] = React.useState<SceneNode | null>(null);
  const [selectedNodeId, setSelectedNodeId] = React.useState<string>("node-core");
  const [paused, setPaused] = React.useState(false);
  const [webglError, setWebglError] = React.useState(false);
  const resetCamRef = React.useRef<(() => void) | null>(null);

  const graph = React.useMemo(() => buildSceneGraph(asset, lintReport), [asset, lintReport]);

  React.useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setWebglError(true);
      return;
    }
    setWebglError(false);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      44,
      (container.clientWidth || 640) / (container.clientHeight || 420),
      0.1,
      100
    );

    const spherical = { theta: 0.08, phi: 1.46, radius: 9.8 };
    const targetSpherical = { theta: 0.08, phi: 1.46, radius: 9.8 };
    const updateCameraFromSpherical = () => {
      camera.position.x = spherical.radius * Math.sin(spherical.phi) * Math.sin(spherical.theta);
      camera.position.y = spherical.radius * Math.cos(spherical.phi);
      camera.position.z = spherical.radius * Math.sin(spherical.phi) * Math.cos(spherical.theta);
      camera.lookAt(0, 0, 0);
    };
    updateCameraFromSpherical();

    resetCamRef.current = () => {
      targetSpherical.theta = 0.08;
      targetSpherical.phi = 1.46;
      targetSpherical.radius = 9.8;
    };

    // Lighting — soft Lovable-style iridescent aurora studio lights
    scene.add(new THREE.AmbientLight(theme === "dark" ? 0xc7d2fe : 0xffffff, theme === "dark" ? 0.75 : 1.15));
    const keyLight = new THREE.PointLight(0x818cf8, 26, 30);
    keyLight.position.set(5, 5, 6);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0xf472b6, 18, 28);
    rimLight.position.set(-6, -3, 4);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0x34d399, 14, 24);
    fillLight.position.set(2, -5, -4);
    scene.add(fillLight);

    // Subtle ambient star/dust field
    const dustCount = 140;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i += 1) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 18;
      dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 11;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 10 - 2;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: theme === "dark" ? 0x94a3b8 : 0x6366f1,
      size: 0.045,
      transparent: true,
      opacity: theme === "dark" ? 0.42 : 0.25,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    // Subtle horizon floor grid
    const grid = new THREE.GridHelper(
      16,
      20,
      theme === "dark" ? 0x312e81 : 0xc7d2fe,
      theme === "dark" ? 0x1e2436 : 0xe2e8f0
    );
    grid.position.y = -2.55;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = theme === "dark" ? 0.35 : 0.45;
    scene.add(grid);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Build 3D nodes
    const nodePosMap = new Map<string, THREE.Vector3>();
    const interactiveMeshes: THREE.Mesh[] = [];
    const rings: THREE.Mesh[] = [];
    const disposableGeos: THREE.BufferGeometry[] = [dustGeo];
    const disposableMats: THREE.Material[] = [dustMat];

    for (const node of graph.nodes) {
      const pos = new THREE.Vector3(...node.position);
      nodePosMap.set(node.id, pos);

      const geo =
        node.kind === "core"
          ? new THREE.IcosahedronGeometry(node.radius, 1)
          : node.kind === "eval"
            ? new THREE.OctahedronGeometry(node.radius, 0)
            : node.kind === "stage"
              ? new THREE.DodecahedronGeometry(node.radius, 0)
              : new THREE.SphereGeometry(node.radius, 24, 24);
      disposableGeos.push(geo);

      const baseColor = node.kind === "core" ? KIND_HEX.core : HEALTH_HEX[node.health];
      const mat = new THREE.MeshPhysicalMaterial({
        color: baseColor,
        emissive: HEALTH_HEX[node.health],
        emissiveIntensity: node.kind === "core" ? 0.42 : 0.24,
        roughness: 0.22,
        metalness: 0.18,
        transmission: 0.28,
        clearcoat: 0.8,
        clearcoatRoughness: 0.18,
      });
      disposableMats.push(mat);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      mesh.userData = { node };
      rootGroup.add(mesh);
      interactiveMeshes.push(mesh);

      // Orbital status halo around each node
      const ringGeo = new THREE.TorusGeometry(node.radius * 1.38, 0.02, 10, 48);
      const ringMat = new THREE.MeshBasicMaterial({
        color: HEALTH_HEX[node.health],
        transparent: true,
        opacity: node.id === selectedNodeId ? 0.9 : 0.38,
      });
      disposableGeos.push(ringGeo);
      disposableMats.push(ringMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.copy(pos);
      ring.rotation.x = Math.PI / 2.6;
      rootGroup.add(ring);
      rings.push(ring);
    }

    // Build curved edges & animated flow orbs
    interface FlowOrb {
      mesh: THREE.Mesh;
      curve: THREE.QuadraticBezierCurve3;
      offset: number;
      speed: number;
    }
    const flowOrbs: FlowOrb[] = [];
    const orbGeo = new THREE.SphereGeometry(0.085, 12, 12);
    disposableGeos.push(orbGeo);

    graph.edges.forEach((edge, idx) => {
      const a = nodePosMap.get(edge.from);
      const b = nodePosMap.get(edge.to);
      if (!a || !b) return;
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.y += edge.kind === "feedback" ? -0.95 : 0.45;
      mid.z += edge.kind === "feedback" ? -0.75 : 0.4;

      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const points = curve.getPoints(36);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
      const lineColor = edge.kind === "feedback" ? 0xf472b6 : 0x60a5fa;
      const lineMat = new THREE.LineBasicMaterial({
        color: lineColor,
        transparent: true,
        opacity: edge.kind === "feedback" ? 0.65 : 0.48,
      });
      disposableGeos.push(lineGeo);
      disposableMats.push(lineMat);
      rootGroup.add(new THREE.Line(lineGeo, lineMat));

      const orbMat = new THREE.MeshBasicMaterial({ color: lineColor });
      disposableMats.push(orbMat);
      const orb = new THREE.Mesh(orbGeo, orbMat);
      rootGroup.add(orb);
      flowOrbs.push({
        mesh: orb,
        curve,
        offset: (idx * 0.23) % 1,
        speed: isRunning ? 0.55 : edge.kind === "feedback" ? 0.22 : 0.28,
      });
    });

    // Pointer interaction (drag to orbit, wheel to zoom, click to select node)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(-99, -99);
    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;

    const updatePointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      moved = false;
      lastX = e.clientX;
      lastY = e.clientY;
      updatePointer(e);
    };

    const onPointerMove = (e: PointerEvent) => {
      updatePointer(e);
      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
        lastX = e.clientX;
        lastY = e.clientY;
        targetSpherical.theta -= dx * 0.007;
        targetSpherical.phi = Math.max(0.55, Math.min(2.35, targetSpherical.phi - dy * 0.007));
      } else {
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(interactiveMeshes, false);
        if (hits.length > 0) {
          const hitNode = hits[0].object.userData.node as SceneNode;
          setHoveredNode(hitNode);
          renderer.domElement.style.cursor = "pointer";
        } else {
          setHoveredNode(null);
          renderer.domElement.style.cursor = "grab";
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!moved) {
        updatePointer(e);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(interactiveMeshes, false);
        if (hits.length > 0) {
          const hitNode = hits[0].object.userData.node as SceneNode;
          setSelectedNodeId(hitNode.id);
          onFocusSection(hitNode.sectionKey);
        }
      }
      dragging = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetSpherical.radius = Math.max(5.5, Math.min(16, targetSpherical.radius + e.deltaY * 0.005));
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();
    let elapsed = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = clock.getDelta();
      if (!paused) {
        elapsed += dt;
        interactiveMeshes.forEach((m, i) => {
          m.rotation.y += dt * (i === 3 ? 0.35 : 0.22);
          m.rotation.x += dt * 0.12;
          const base = (m.userData.node as SceneNode).position[1];
          m.position.y = base + Math.sin(elapsed * 1.4 + i) * 0.07;
        });
        rings.forEach((r, i) => {
          r.rotation.z += dt * (i % 2 === 0 ? 0.55 : -0.45);
          const base = graph.nodes[i].position[1];
          r.position.y = base + Math.sin(elapsed * 1.4 + i) * 0.07;
        });
        flowOrbs.forEach((orb) => {
          const t = (elapsed * orb.speed + orb.offset) % 1;
          orb.mesh.position.copy(orb.curve.getPoint(t));
        });
        dustPoints.rotation.y += dt * 0.025;
      }

      spherical.theta += (targetSpherical.theta - spherical.theta) * 0.09;
      spherical.phi += (targetSpherical.phi - spherical.phi) * 0.09;
      spherical.radius += (targetSpherical.radius - spherical.radius) * 0.09;
      updateCameraFromSpherical();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [graph, theme, paused, isRunning, selectedNodeId, onFocusSection]);

  if (webglError) {
    return (
      <div className="canvas-fallback">
        <h4>Context &amp; Loop Topology (2D Fallback)</h4>
        <div className="fallback-nodes">
          {graph.nodes.map((n) => (
            <button
              key={n.id}
              type="button"
              className={`hud-chip sev-${n.health}`}
              onClick={() => onFocusSection(n.sectionKey)}
            >
              <strong>{n.label}</strong>
              <span>{n.sublabel}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="three-stage">
      <div ref={mountRef} className="three-mount" aria-label="Interactive 3D Context and Loop Canvas" />

      <div className="canvas-hud-top">
        <div className="glass-badge">
          <span className={`dot dot-${lintReport.hasCriticalBlocker ? "error" : lintReport.score >= 85 ? "pass" : "warn"}`} />
          <strong>{graph.loopPattern.replace("-", " ").toUpperCase()}</strong>
          <span className="muted">· {graph.nodes.length} nodes · drag to orbit · click node to edit</span>
        </div>
        <div className="row-gap">
          <button className="glass-btn" type="button" onClick={() => setPaused((p) => !p)}>
            {paused ? "▶ Play" : "⏸ Pause"}
          </button>
          <button className="glass-btn" type="button" onClick={() => resetCamRef.current?.()}>
            Reset View
          </button>
        </div>
      </div>

      {hoveredNode && (
        <div className="canvas-tooltip">
          <div className="row-gap">
            <span className={`dot dot-${hoveredNode.health}`} />
            <strong>{hoveredNode.label}</strong>
          </div>
          <span className="muted">{hoveredNode.sublabel} — click to jump to section</span>
        </div>
      )}

      <div className="canvas-hud-bottom">
        {graph.nodes.map((n) => (
          <button
            key={n.id}
            type="button"
            className={`hud-chip ${selectedNodeId === n.id ? "selected" : ""}`}
            onClick={() => {
              setSelectedNodeId(n.id);
              onFocusSection(n.sectionKey);
            }}
          >
            <span className={`dot dot-${n.health}`} />
            <span>{n.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
