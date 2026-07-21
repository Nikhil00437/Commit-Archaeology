import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars, Grid } from '@react-three/drei';

/* ---------------- 3D: instanced terrain ---------------- */
const Terrain = React.memo(function Terrain({ count, px, pz, widths, heights, colors, reveal, dataKey, hoveredId, selectedId, onHover, onSelect }) {
  const meshRef = useRef(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const cur = useRef(null);
  const tgt = useRef(null);
  const spd = useRef(null);
  const anim = useRef(true);
  const seenKey = useRef(null);
  const revealRef = useRef(reveal);
  revealRef.current = reveal;

  useEffect(() => {
    if (!count) return;
    if (!cur.current || cur.current.h.length !== count) {
      cur.current = { x: new Float32Array(count), z: new Float32Array(count), h: new Float32Array(count) };
      tgt.current = { x: new Float32Array(count), z: new Float32Array(count), h: new Float32Array(count) };
      spd.current = new Float32Array(count);
      for (let i = 0; i < count; i++) spd.current[i] = 2.4 + (((i * 97) % 173) / 173) * 1.8;
      seenKey.current = null;
    }
    const t = tgt.current;
    t.x.set(px); t.z.set(pz);
    for (let i = 0; i < count; i++) t.h[i] = i < reveal ? heights[i] : 0.0001;
    if (seenKey.current !== dataKey) {
      seenKey.current = dataKey;
      cur.current.x.set(px); cur.current.z.set(pz);
      for (let i = 0; i < count; i++) {
        const stagger = 1 - Math.pow(1 - i / count, 0.6);
        cur.current.h[i] = -t.h[i] * stagger * 0.7;
      }
    }
    anim.current = true;
  }, [count, px, pz, heights, reveal, dataKey]);

  useEffect(() => {
    const m = meshRef.current;
    if (!m || !count) return;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) { c.setRGB(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]); m.setColorAt(i, c); }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [colors, count]);

  useEffect(() => {
    const m = meshRef.current;
    if (m) m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }, [count]);

  useFrame((_, dt) => {
    if (!anim.current) return;
    const m = meshRef.current;
    if (!m) return;
    const c = cur.current, t = tgt.current, s = spd.current;
    const d = Math.min(dt, 0.05);
    let maxD = 0;
    for (let i = 0; i < count; i++) {
      const k = 1 - Math.exp(-d * s[i]);
      const dx = (t.x[i] - c.x[i]) * k, dz = (t.z[i] - c.z[i]) * k, dh = (t.h[i] - c.h[i]) * k;
      c.x[i] += dx; c.z[i] += dz; c.h[i] += dh;
      const ad = Math.abs(dx) + Math.abs(dz) + Math.abs(dh);
      if (ad > maxD) maxD = ad;
      dummy.position.set(c.x[i], c.h[i] * 0.5, c.z[i]);
      dummy.scale.set(widths[i], Math.max(c.h[i], 0.0001), widths[i]);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    if (maxD < 0.0045) anim.current = false;
  });

  const handleMove = useCallback((e) => {
    e.stopPropagation();
    const id = e.instanceId;
    if (id == null || id >= revealRef.current) onHover(null);
    else onHover(id);
  }, [onHover]);
  const handleOut = useCallback(() => onHover(null), [onHover]);
  const handleClick = useCallback((e) => {
    e.stopPropagation();
    const id = e.instanceId;
    if (id != null && id < revealRef.current) onSelect(id);
  }, [onSelect]);

  return (
    <group>
      <instancedMesh key={count} ref={meshRef} args={[undefined, undefined, count]} frustumCulled={false}
        onPointerMove={handleMove} onPointerOut={handleOut} onClick={handleClick}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.48} metalness={0.12} />
      </instancedMesh>
      {hoveredId != null && hoveredId < reveal && (
        <mesh position={[px[hoveredId], heights[hoveredId] + 0.35, pz[hoveredId]]}>
          <boxGeometry args={[widths[hoveredId] + 0.7, 0.35, widths[hoveredId] + 0.7]} />
          <meshBasicMaterial color="#5eead4" wireframe transparent opacity={0.9} />
        </mesh>
      )}
      {selectedId != null && selectedId < reveal && (
        <>
          <mesh position={[px[selectedId], (heights[selectedId] + 8) / 2, pz[selectedId]]}>
            <cylinderGeometry args={[0.16, 0.16, heights[selectedId] + 8, 8, 1, true]} />
            <meshBasicMaterial color="#a78bfa" transparent opacity={0.55} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[px[selectedId], heights[selectedId] + 0.5, pz[selectedId]]}>
            <boxGeometry args={[widths[selectedId] + 1.1, 0.5, widths[selectedId] + 1.1]} />
            <meshBasicMaterial color="#a78bfa" wireframe transparent opacity={0.9} />
          </mesh>
        </>
      )}
    </group>
  );
});

function Ground({ ext }) {
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.06, 0]}>
        <circleGeometry args={[ext * 1.4 + 14, 72]} />
        <meshStandardMaterial color="#0a0f19" roughness={0.95} metalness={0} />
      </mesh>
      <Grid position={[0, 0.02, 0]} infiniteGrid cellSize={3} cellThickness={0.6} cellColor="#16233a"
        sectionSize={15} sectionThickness={1} sectionColor="#1e3a5f"
        fadeDistance={ext * 2.8 + 60} fadeStrength={1.6} followCamera={false} />
    </>
  );
}

function CameraRig({ fitKey, extX, extZ, focusReq }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls);
  const focusRef = useRef(null);
  useEffect(() => {
    const dist = Math.hypot(extX, extZ);
    camera.position.set(extX * 0.18, dist * 0.62 + 24, dist * 1.05 + 36);
    if (controls) { controls.target.set(0, 0, 0); controls.update(); }
    focusRef.current = null;
  }, [fitKey, controls]);
  useEffect(() => {
    if (focusReq) focusRef.current = { t: new THREE.Vector3(...focusReq.target), p: new THREE.Vector3(...focusReq.cam) };
  }, [focusReq]);
  useEffect(() => {
    if (!controls) return;
    const cancel = () => { focusRef.current = null; };
    controls.addEventListener('start', cancel);
    return () => controls.removeEventListener('start', cancel);
  }, [controls]);
  useFrame((_, dt) => {
    const f = focusRef.current;
    if (!f || !controls) return;
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * 3.4);
    controls.target.lerp(f.t, k);
    camera.position.lerp(f.p, k);
    controls.update();
    if (controls.target.distanceTo(f.t) < 0.25 && camera.position.distanceTo(f.p) < 0.5) focusRef.current = null;
  });
  return null;
}

function FpsMeter({ onFps }) {
  const acc = useRef({ t: 0, f: 0 });
  useFrame((_, dt) => {
    acc.current.t += dt; acc.current.f++;
    if (acc.current.t >= 0.5) { onFps(Math.round(acc.current.f / acc.current.t)); acc.current.t = 0; acc.current.f = 0; }
  });
  return null;
}

function Scene(props) {
  const ext = Math.max(props.extX, props.extZ);
  return (
    <>
      <color attach="background" args={['#05070c']} />
      <fog key={Math.round(ext)} attach="fog" args={['#05070c', ext * 0.7 + 30, ext * 3.4 + 180]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[60, 90, 30]} intensity={1.2} />
      <directionalLight position={[-50, 40, -70]} intensity={0.4} color="#8b9dff" />
      <Stars radius={520} depth={80} count={3200} factor={4} saturation={0.4} fade speed={0.6} />
      <Ground ext={ext} />
      <Terrain {...props} />
      <CameraRig fitKey={props.fitKey} extX={props.extX} extZ={props.extZ} focusReq={props.focusReq} />
      <FpsMeter onFps={props.onFps} />
      <OrbitControls makeDefault enableDamping dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2 - 0.04} minDistance={6} maxDistance={ext * 4 + 220}
        autoRotate={props.autoRotate} autoRotateSpeed={0.5} />
    </>
  );
}

export default function TopographyScene(props) {
  return (
    <Canvas className="gt-canvas" dpr={[1, 1.75]}
      camera={{ fov: 55, near: 0.5, far: 2600, position: [0, 120, 220] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onPointerMissed={props.onPointerMissed}>
      <Scene {...props} />
    </Canvas>
  );
}
