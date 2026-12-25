'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { batchStatic } from './static-batch';

/**
 * Draws a static subtree as a handful of merged meshes. The authored meshes
 * stay mounted but hidden, so they remain the click targets and React still
 * owns them; anything animated or shader-driven is left alone.
 * Change `version` whenever a colour inside the subtree changes.
 */
export function StaticBatch({
  version,
  children,
}: {
  version?: unknown;
  children: ReactNode;
}) {
  const root = useRef<THREE.Group>(null);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    if (!root.current) return;
    const release = batchStatic(root.current);
    invalidate();
    return release;
  }, [version, invalidate]);
  return <group ref={root}>{children}</group>;
}
