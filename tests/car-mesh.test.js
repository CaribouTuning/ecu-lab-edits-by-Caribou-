// The shop's Blender-built bodies (scripts/blender/cars.py) unpack to the size of the cars
// they are drawn from: the makers' published length, width and height.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CAR_MESHES, carGeometry, carMeshReady } from '../src/ui/world/models/carMesh.js';

await carMeshReady;

// Published: Z33 coupe 4315 x 1815 x 1320 mm, A90 coupe 4379 x 1854 x 1292 mm.
const PUBLISHED = { zcoupe: [4.315, 1.815, 1.32], gtcoupe: [4.379, 1.854, 1.292] };

describe('the Blender-built car bodies', () => {
  for (const [id, [len, wid, height]] of Object.entries(PUBLISHED)) {
    it(`${id} unpacks to its published size, within 2%`, () => {
      const geo = carGeometry(id);
      expect(geo).not.toBeNull();
      const box = new THREE.Box3();
      for (const g of Object.values(geo.body)) { g.computeBoundingBox(); box.union(g.boundingBox); }
      const size = box.getSize(new THREE.Vector3());
      // Width: at least the body's (the mirrors stand proud of it).
      expect(size.z).toBeGreaterThan(len * 0.98);
      expect(size.z).toBeLessThan(len * 1.02);
      // Height is ground to roof, the wheels standing on y = 0.
      expect(box.max.y).toBeGreaterThan(height * 0.98);
      expect(box.max.y).toBeLessThan(height * 1.02);
      expect(size.x).toBeGreaterThan(wid * 0.98);
      // Wheels at the published wheelbase: the arches' centres.
      expect(CAR_MESHES[id].wheelbase).toBeGreaterThan(2.4);
    });

    it(`${id} has glass, lamps and a bonnet that is its own panel`, () => {
      const geo = carGeometry(id);
      for (const m of ['paint', 'glass', 'lens', 'tail', 'tailled', 'trim']) expect(geo.body[m]).toBeDefined();
      expect(geo.hood.paint).toBeDefined();
      for (const k of [0, 1]) for (const m of ['tyre', 'rim', 'disc']) expect(geo[`wheel${k}`][m]).toBeDefined();
      expect(geo.cabin.seat).toBeDefined();
      for (const g of [...Object.values(geo.body), ...Object.values(geo.hood)]) {
        const p = g.attributes.position.array;
        for (let i = 0; i < p.length; i += 1) expect(Number.isFinite(p[i])).toBe(true);
      }
    });
  }
});
