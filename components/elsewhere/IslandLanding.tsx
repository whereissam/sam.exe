'use client';
import { useRef, useState, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useCursor } from '@react-three/drei';
import { useRouter } from 'next/navigation';
import type { Vector3 } from 'three';
import { PortalInscription } from '../world/RoomPortal';
function Part({
  at,
  size,
  color,
}: {
  at: [number, number, number];
  size: [number, number, number];
  color: string;
}) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.8} />
    </mesh>
  );
}
/** A homebound ferry sign beside the platform, with lettering on its surface. */
export default function IslandLanding({
  player,
  origin = 0,
  active,
}: {
  player: RefObject<Vector3>;
  origin?: number;
  active: boolean;
}) {
  const router = useRouter();
  const [hover, setHover] = useState(false),
    [near, setNear] = useState(false);
  const wasNear = useRef(false);
  useCursor(hover);
  useFrame(() => {
    const close =
      active &&
      Math.hypot(player.current.x - origin + 5.2, player.current.z - 0.75) <
        2.2;
    if (close !== wasNear.current) {
      wasNear.current = close;
      setNear(close);
    }
  });
  const enter = () => router.push('/');
  return (
    <group
      position={[-5.2, 0, 0.75]}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta < 5) enter();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
      }}
      onPointerOut={() => setHover(false)}
    >
      <Part at={[0, 0.07, 0]} size={[0.5, 0.14, 0.45]} color="#b6a17b" />
      <Part at={[0, 1, 0]} size={[0.12, 2, 0.12]} color="#7d6851" />
      <Part
        at={[0, 1.73, 0]}
        size={[1.25, 0.46, 0.12]}
        color={hover || near ? '#527f70' : '#36594d'}
      />
      <PortalInscription
        text="← 回主島 · ISLAND"
        at={[0, 1.76, 0.066]}
        width={1.12}
      />
      <Part at={[0, 1.35, 0]} size={[1.06, 0.24, 0.1]} color="#36594d" />
      <PortalInscription
        text={hover || near ? '點路標返回 · RETURN' : '返島渡口 · HOMEBOUND'}
        at={[0, 1.35, 0.056]}
        width={0.95}
      />
      <mesh position={[0, 0.73, 0.11]}>
        <torusGeometry args={[0.25, 0.065, 8, 32]} />
        <meshStandardMaterial color="#e8d7ad" />
      </mesh>
      {[-1, 1].map((side) => (
        <Part
          key={side}
          at={[side * 0.25, 0.73, 0.16]}
          size={[0.07, 0.12, 0.07]}
          color="#ac7155"
        />
      ))}
      <mesh position={[0, 2.12, 0]}>
        <sphereGeometry args={[0.09, 12, 8]} />
        <meshStandardMaterial
          color="#e5cc8e"
          emissive="#d8ba74"
          emissiveIntensity={hover || near ? 0.7 : 0.12}
        />
      </mesh>
      <Html center position={[0, 1.7, 0]}>
        <button
          className="ground-key-target"
          onClick={enter}
          aria-label="從返島渡口回主島"
        >
          回主島
        </button>
      </Html>
    </group>
  );
}
