'use client';
/* oxlint-disable react/react-compiler -- Lift simulation and avatar pose are shared frame refs. */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { Group } from 'three';
import { SUMMIT_LANDING } from './city-layout';
import { harborHeight } from './island-layout';
import type { Point } from './movement';

import { createSummitRide, summitPose, type SummitRide } from './summit-lift';
export default function SummitLift({
  ride,
  player,
  autonomous,
  character,
  paused,
  onActive,
  onView,
}: {
  ride: RefObject<SummitRide>;
  player: RefObject<Point>;
  autonomous: RefObject<boolean>;
  character: 'sam' | 'companion';
  paused: boolean;
  onActive: (active: boolean) => void;
  onView: (enabled: boolean) => void;
}) {
  const platform = useRef<Group>(null);
  const [menu, setMenu] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [docked, setDocked] = useState(false);
  const wasDocked = useRef(false);
  const [near, setNear] = useState(false);
  const [inside, setInside] = useState(false);
  const wasInside = useRef(false);
  const wasNear = useRef(false);
  const [active, setActive] = useState(false);
  const { invalidate } = useThree();
  useEffect(() => {
    if (!active || (!menu && !hovered)) return;
    const timeout = setTimeout(() => {
      setMenu(false);
      setHovered(false);
    }, 5000);
    return () => clearTimeout(timeout);
  }, [active, menu, hovered]);
  const returnDown = () => {
    onView(false);
    ride.current.returning = true;
    setMenu(false);
    setHovered(false);
    invalidate();
  };
  useEffect(() => {
    if (!active) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (ride.current.firstPerson) onView(false);
        else ride.current.returning = true;
        setMenu(false);
        setHovered(false);
        invalidate();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [active, ride, invalidate, onView]);
  useFrame((_, delta) => {
    if (paused) return;
    const r = ride.current;
    const close =
      !autonomous.current &&
      harborHeight(player.current) >= 6.9 &&
      Math.hypot(player.current.x - 3.5, player.current.z + 18) < 1.4;
    const boarded =
      Math.hypot(
        player.current.x - SUMMIT_LANDING.x,
        player.current.z - SUMMIT_LANDING.z,
      ) < 0.5;
    if (boarded !== wasInside.current) {
      wasInside.current = boarded;
      setInside(boarded);
    }
    if (close !== wasNear.current) {
      wasNear.current = close;
      setNear(close);
    }
    if (r.active) {
      r.progress = Math.max(
        0,
        Math.min(
          1,
          r.progress + (Math.min(delta, 0.05) / 12) * (r.returning ? -1 : 1),
        ),
      );
      r.pose = summitPose(r.progress);
      const atTop = r.progress === 1 && !r.returning;
      if (atTop !== wasDocked.current) {
        wasDocked.current = atTop;
        setDocked(atTop);
      }
      if (r.returning && r.progress === 0) {
        r.active = false;
        setActive(false);
        onActive(false);
      }
      invalidate();
    }
    if (platform.current)
      platform.current.position.set(r.pose.x, r.pose.y - 0.12, r.pose.z);
  }, -1);
  function ascend() {
    if (paused || !near || !inside || ride.current.active) return;
    Object.assign(ride.current, createSummitRide(), {
      active: true,
      character,
    });
    setMenu(false);
    setHovered(false);
    setActive(true);
    onActive(true);
    invalidate();
  }
  return (
    <group>
      {/* A brass astrolabe becomes a lift when the traveller discovers it. */}
      <group
        position={[3.5, 7.04, -18]}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta < 5) ascend();
        }}
      >
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.92, 1.05, 48]} />
          <meshStandardMaterial color="#b69c65" />
        </mesh>
        <mesh position={[0.72, 0.42, 0]}>
          <cylinderGeometry args={[0.08, 0.12, 0.84, 8]} />
          <meshStandardMaterial color="#b69c65" />
        </mesh>
        <mesh position={[0.72, 0.92, 0]} rotation={[0.4, 0, 0.3]}>
          <torusGeometry args={[0.23, 0.035, 8, 32]} />
          <meshStandardMaterial
            color="#dac28d"
            emissive="#d7ba78"
            emissiveIntensity={near ? 0.65 : 0.05}
          />
        </mesh>
        {near && !active && (
          <Html center position={[0, 1.4, 0]}>
            <button
              className="summit-whisper"
              disabled={paused || !inside}
              onClick={ascend}
            >
              {inside ? '點星環 · 登上塔頂' : '從欄杆缺口進入星環'}
            </button>
          </Html>
        )}
      </group>
      <group
        ref={platform}
        position={[3.5, 7, -18]}
        onPointerOver={(e) => {
          if (!active) return;
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
        onClick={(e) => {
          if (!active || e.delta > 5) return;
          e.stopPropagation();
          setMenu((v) => !v);
        }}
      >
        <mesh>
          <cylinderGeometry args={[0.9, 0.76, 0.18, 32]} />
          <meshStandardMaterial color="#d8dcca" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.1, 0]}>
          <ringGeometry args={[0.68, 0.72, 48]} />
          <meshStandardMaterial color="#b69c65" />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <mesh
            key={i}
            position={[
              Math.cos((i * Math.PI) / 2) * 0.83,
              0.48,
              Math.sin((i * Math.PI) / 2) * 0.83,
            ]}
          >
            <cylinderGeometry args={[0.025, 0.025, 0.8, 6]} />
            <meshStandardMaterial color="#b69c65" />
          </mesh>
        ))}
        <mesh position={[0, 0.88, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry
            args={[SUMMIT_LANDING.radius, 0.025, 6, 48, SUMMIT_LANDING.arc]}
          />
          <meshStandardMaterial color="#b69c65" />
        </mesh>
        {active && (
          <Html center position={[0, 0.8, 0]}>
            <button
              className="fleet-key"
              disabled={paused}
              onClick={() => setMenu(true)}
              aria-label="平台操作：觀景或返回廣場"
            >
              平台操作
            </button>
          </Html>
        )}
        {active && (menu || hovered) && !ride.current.firstPerson && (
          <Html center position={[1.2, 0.65, 0]}>
            <div
              className="summit-actions"
              onPointerOver={() => setHovered(true)}
            >
              {docked && (
                <button
                  className="summit-whisper"
                  disabled={paused}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenu(false);
                    setHovered(false);
                    onView(true);
                  }}
                >
                  第一人稱觀景
                </button>
              )}
              <button
                className="summit-whisper"
                disabled={paused}
                onClick={(e) => {
                  e.stopPropagation();
                  returnDown();
                }}
              >
                返回廣場 ↓
              </button>
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}
