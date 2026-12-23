'use client';
/* oxlint-disable react/react-compiler -- Camera orientation and pose are frame refs. */
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { PerspectiveCamera, Vector3 } from 'three';
import { Eye, ArrowDown } from 'lucide-react';
import type { SummitRide } from './summit-lift';
import { screenCentre } from './VisitorBoat';

/** A real perspective camera at eye level, independent of the island's orthographic orbit. */
export default function SummitView({
  ride,
  paused,
  onExit,
  onReturn,
}: {
  ride: RefObject<SummitRide>;
  paused: boolean;
  onExit: () => void;
  onReturn: () => void;
}) {
  const { get, set, gl, size, invalidate } = useThree();
  const camera = useMemo(() => new PerspectiveCamera(65, 1, 0.04, 500), []);
  const look = useRef({ yaw: 0, pitch: -0.3 });
  const target = useMemo(() => new Vector3(), []);
  useEffect(() => {
    const previous = get().camera;
    set({ camera });
    invalidate();
    return () => {
      set({ camera: previous });
      invalidate();
    };
  }, [camera, get, set, invalidate]);
  useEffect(() => {
    camera.aspect = size.width / size.height;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, invalidate]);
  useEffect(() => {
    const element = gl.domElement;
    let pointer: number | null = null,
      x = 0,
      y = 0;
    const down = (e: PointerEvent) => {
      if (paused || !e.isPrimary) return;
      pointer = e.pointerId;
      x = e.clientX;
      y = e.clientY;
      element.setPointerCapture(e.pointerId);
      e.stopImmediatePropagation();
    };
    const move = (e: PointerEvent) => {
      if (paused || e.pointerId !== pointer) return;
      look.current.yaw -= (e.clientX - x) * 0.005;
      look.current.pitch = Math.max(
        -1.4,
        Math.min(1.3, look.current.pitch + (e.clientY - y) * 0.005),
      );
      x = e.clientX;
      y = e.clientY;
      e.stopImmediatePropagation();
      invalidate();
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      if (element.hasPointerCapture(e.pointerId))
        element.releasePointerCapture(e.pointerId);
      e.stopImmediatePropagation();
    };
    const click = (e: MouseEvent) => e.stopImmediatePropagation();
    element.addEventListener('pointerdown', down, true);
    element.addEventListener('pointermove', move, true);
    element.addEventListener('pointerup', up, true);
    element.addEventListener('pointercancel', up, true);
    element.addEventListener('click', click, true);
    return () => {
      element.removeEventListener('pointerdown', down, true);
      element.removeEventListener('pointermove', move, true);
      element.removeEventListener('pointerup', up, true);
      element.removeEventListener('pointercancel', up, true);
      element.removeEventListener('click', click, true);
    };
  }, [gl, paused, invalidate]);
  useFrame(() => {
    const p = ride.current.pose,
      { yaw, pitch } = look.current;
    camera.position.set(p.x, p.y - 0.8 + 1.43, p.z);
    target.set(
      p.x + Math.sin(yaw) * Math.cos(pitch),
      camera.position.y + Math.sin(pitch),
      p.z + Math.cos(yaw) * Math.cos(pitch),
    );
    camera.lookAt(target);
  }, -0.5);
  return (
    <Html fullscreen calculatePosition={screenCentre} style={{ pointerEvents: 'none' }}>
      <div className="summit-view-tools">
        <button
          title="外部視角（Esc）"
          aria-label="切回外部視角"
          onClick={onExit}
        >
          <Eye size={18} />
        </button>
        <button title="返回廣場" aria-label="返回廣場" onClick={onReturn}>
          <ArrowDown size={18} />
        </button>
      </div>
      <span className="summit-view-hint">拖曳環顧四周 · Esc 返回外部視角</span>
    </Html>
  );
}
