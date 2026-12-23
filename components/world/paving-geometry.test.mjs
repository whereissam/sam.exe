import { test, expect } from 'bun:test';
import { Mesh, MeshBasicMaterial, DoubleSide, Raycaster, Vector3 } from 'three';
import { pavingGeometry } from './paving-geometry';
import {
  CITY_WATERCOURSES,
  CITY_WATER_ANGLES,
  CITY_TERRACES,
} from './city-layout';
test('paving has real openings along every channel and solid banks on both sides', () => {
  for (const [i, t] of CITY_TERRACES.entries()) {
    const c = CITY_WATERCOURSES[2 - i],
      g = pavingGeometry(t.inner, t.outer, c.width);
    const m = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = t.y - 0.28;
    m.updateMatrixWorld();
    for (const angle of CITY_WATER_ANGLES)
      for (const fraction of [0.2, 0.5, 0.8]) {
        const radius =
          Math.max(t.inner, 2.3) +
          (t.outer - Math.max(t.inner, 2.3)) * fraction;
        for (const offset of [0, -c.width / 2 - 0.08, c.width / 2 + 0.08]) {
          const x = Math.sin(angle) * radius + Math.cos(angle) * offset,
            z = Math.cos(angle) * radius - Math.sin(angle) * offset;
          const ray = new Raycaster(
            new Vector3(x, t.y + 2, z),
            new Vector3(0, -1, 0),
          );
          const hits = ray.intersectObject(m);
          expect(hits.length > 0).toBe(offset !== 0);
          if (hits.length) expect(hits[0].point.y).toBeCloseTo(t.y);
        }
      }
    g.dispose();
    m.material.dispose();
  }
});
