'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Html, useCursor } from '@react-three/drei';
import { CanvasTexture, SRGBColorSpace } from 'three';
import { linkedRooms, type LinkedRoom } from './room-links';

type Vec = [number, number, number];
const cream = '#e8dcc1',
  ink = '#344d49',
  brass = '#bd9b61';
function Part({
  at,
  size,
  color = cream,
}: {
  at: Vec;
  size: Vec;
  color?: string;
}) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.72} />
    </mesh>
  );
}
/** Lettering belongs to the object surface; no remote fonts or HTML nameplate. */
export function PortalInscription({
  text,
  at,
  width = 1,
  rotation = [0, 0, 0],
}: {
  text: string;
  at: Vec;
  width?: number;
  rotation?: Vec;
}) {
  const map = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = cream;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '500 40px sans-serif';
    ctx.fillText(text, 256, 48, 490);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, [text]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <mesh position={at} rotation={rotation}>
      <planeGeometry args={[width, (width * 96) / 512]} />
      <meshBasicMaterial
        map={map}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

/** A shared brass stamp is the only repeated navigation mark; the object itself is unique. */
export function RoomPortal({
  to,
  action,
  at,
  rotation = [0, 0, 0],
  scale = 1,
  children,
  labelAt = [0, 1.9, 0],
}: {
  to: LinkedRoom;
  action: string;
  at: Vec;
  rotation?: Vec;
  scale?: number;
  children: ReactNode;
  labelAt?: Vec;
}) {
  const router = useRouter();
  const destination = linkedRooms.find((room) => room.id === to)!;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const active = hovered || focused;
  useCursor(active);
  const enter = () => router.push(destination.href);
  return (
    <group
      position={at}
      rotation={rotation}
      scale={scale}
      onClick={(event) => {
        event.stopPropagation();
        if (event.delta <= 5) enter();
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      {children}
      <mesh position={[0, 0.025, 0.8]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.1, 0.14, 24]} />
        <meshBasicMaterial
          color={active ? '#f1d59b' : brass}
          toneMapped={false}
        />
      </mesh>
      <mesh
        position={[0, 0.028, 0.8]}
        rotation={[-Math.PI / 2, 0, -Math.PI / 2]}
      >
        <circleGeometry args={[0.06, 3]} />
        <meshBasicMaterial color={brass} />
      </mesh>
      <Html center position={labelAt} zIndexRange={[8, 0]} pointerEvents="none">
        <button
          className={`room-portal-action ${active ? 'is-visible' : ''}`}
          aria-label={`${action} — ${destination.label}`}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onClick={(event) => {
            event.stopPropagation();
            enter();
          }}
        >
          <span>{action}</span>
          <small>{destination.label} ↗</small>
        </button>
      </Html>
    </group>
  );
}

/** A robot on a shipping sled: the hand-off from a simulated agent to a physical body. */
export function RobotTransferDock() {
  return (
    <>
      <Part at={[0, 0.08, 0]} size={[1.8, 0.16, 1.6]} color="#758c7e" />
      {[-0.57, 0.57].map((x) => (
        <Part
          key={x}
          at={[x, 0.18, 0.05]}
          size={[0.055, 0.05, 1.3]}
          color={brass}
        />
      ))}
      {[-0.8, 0.8].map((x) => (
        <Part
          key={x}
          at={[x, 1.05, -0.55]}
          size={[0.07, 1.8, 0.07]}
          color={ink}
        />
      ))}
      <Part at={[0, 1.95, -0.55]} size={[1.67, 0.16, 0.16]} color={ink} />
      <PortalInscription text="SIM → REAL" at={[0, 1.95, -0.46]} width={1.25} />
      <Part at={[0, 0.88, 0]} size={[0.5, 0.58, 0.32]} />
      <Part at={[0, 1.35, 0.015]} size={[0.56, 0.36, 0.36]} />
      <Part at={[0, 1.37, 0.201]} size={[0.4, 0.09, 0.015]} color={ink} />
      {[-0.2, 0.2].map((x) => (
        <group key={x}>
          <Part at={[x, 0.42, 0]} size={[0.16, 0.38, 0.2]} color="#9bac9c" />
          <Part at={[x, 0.23, 0.1]} size={[0.22, 0.1, 0.4]} color={ink} />
          <Part
            at={[x * 1.9, 0.89, 0]}
            size={[0.12, 0.52, 0.18]}
            color="#af8063"
          />
        </group>
      ))}
      <Part at={[0, 0.93, 0.171]} size={[0.22, 0.15, 0.018]} color={brass} />
    </>
  );
}

/** A sloped network console, with a little physical graph instead of a generic door. */
export function NetworkTerminal({ label = 'AGENT LINK' }: { label?: string }) {
  return (
    <>
      <Part at={[0, 0.42, 0]} size={[1.15, 0.84, 0.8]} color="#8b807d" />
      <Part at={[0, 0.88, 0.05]} size={[1.28, 0.08, 0.96]} color={brass} />
      <group position={[0, 1.15, -0.22]} rotation={[-0.18, 0, 0]}>
        <Part at={[0, 0, 0]} size={[1.08, 0.65, 0.12]} color={ink} />
        <Part at={[0, 0, 0.065]} size={[0.94, 0.51, 0.015]} color="#53746b" />
        {[
          [-0.3, -0.1],
          [0, 0.12],
          [0.3, -0.1],
        ].map(([x, y], i) => (
          <mesh key={i} position={[x, y, 0.085]}>
            <circleGeometry args={[0.055, 12]} />
            <meshBasicMaterial color={cream} />
          </mesh>
        ))}
        <Part
          at={[-0.15, 0.01, 0.084]}
          size={[0.23, 0.016, 0.008]}
          color={cream}
        />
        <Part
          at={[0.15, 0.01, 0.084]}
          size={[0.23, 0.016, 0.008]}
          color={cream}
        />
      </group>
      <PortalInscription text={label} at={[0, 0.57, 0.406]} width={1} />
      {[0, 1, 2].map((i) => (
        <Part
          key={i}
          at={[-0.24 + i * 0.24, 0.94, 0.31]}
          size={[0.12, 0.035, 0.09]}
          color={i === 0 ? '#af8063' : cream}
        />
      ))}
    </>
  );
}

/** Contact sheets stand on an archive cabinet, ready to become the world map. */
export function ContactSheetCabinet() {
  return (
    <>
      <Part at={[0, 0.45, 0]} size={[1.65, 0.9, 0.7]} color="#947657" />
      {[0.23, 0.65].map((y) => (
        <group key={y}>
          <Part at={[0, y, 0.36]} size={[1.49, 0.36, 0.04]} color="#af9572" />
          <Part at={[0, y, 0.398]} size={[0.3, 0.035, 0.05]} color={brass} />
        </group>
      ))}
      <group position={[0, 1.35, -0.18]} rotation={[-0.15, 0, 0]}>
        <Part at={[0, 0, 0]} size={[1.9, 0.92, 0.08]} color={ink} />
        {[-0.6, 0, 0.6].map((x, i) => (
          <group key={x} position={[x, 0, 0.06]}>
            <Part at={[0, 0, 0]} size={[0.51, 0.7, 0.025]} />
            <Part
              at={[0, 0.045, 0.02]}
              size={[0.43, 0.48, 0.015]}
              color={['#90aaa3', '#b7aa87', '#a2ad88'][i]}
            />
            <mesh position={[-0.045, 0.015, 0.037]}>
              <circleGeometry args={[0.19, 3]} />
              <meshBasicMaterial color={['#54766c', '#887860', '#687e58'][i]} />
            </mesh>
            <mesh position={[0.1, 0.17, 0.04]}>
              <circleGeometry args={[0.045, 16]} />
              <meshBasicMaterial color="#edd4a1" />
            </mesh>
          </group>
        ))}
      </group>
      <PortalInscription
        text="MEMORY ATLAS"
        at={[0, 1.84, -0.15]}
        width={1.7}
      />
    </>
  );
}

/** A model railway gives the atlas a way back into the travelling experience. */
export function RailwayDiorama() {
  return (
    <>
      <Part at={[0, 0.1, 0]} size={[2.1, 0.2, 1.2]} color="#a79270" />
      {[-0.24, 0.24].map((z) => (
        <Part
          key={z}
          at={[0, 0.23, z]}
          size={[1.95, 0.04, 0.035]}
          color={ink}
        />
      ))}
      {[-0.8, -0.4, 0, 0.4, 0.8].map((x) => (
        <Part
          key={x}
          at={[x, 0.2, 0]}
          size={[0.08, 0.06, 0.68]}
          color="#7d6952"
        />
      ))}
      <Part at={[0, 0.6, 0]} size={[1.45, 0.58, 0.56]} color="#9db3a4" />
      <Part at={[0, 0.92, 0]} size={[1.6, 0.08, 0.65]} color={ink} />
      {[-0.46, 0, 0.46].map((x) => (
        <Part
          key={x}
          at={[x, 0.7, 0.29]}
          size={[0.3, 0.23, 0.02]}
          color={cream}
        />
      ))}
      {[-0.5, 0.5].flatMap((x) =>
        [-0.28, 0.28].map((z) => (
          <mesh
            key={`${x}:${z}`}
            position={[x, 0.31, z]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry args={[0.12, 0.12, 0.05, 12]} />
            <meshStandardMaterial color={ink} />
          </mesh>
        )),
      )}
      <Part at={[0, 0.34, -0.55]} size={[1.7, 0.35, 0.07]} color={ink} />
      <PortalInscription text="ELSEWHERE" at={[0, 0.34, -0.509]} width={1.5} />
    </>
  );
}
