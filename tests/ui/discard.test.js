// A model swapped out of the shop gives its video memory back.
import { expect, it } from 'vitest';
import { THREE, discard } from '../../src/ui/world/gfx.js';
import { makeEngine } from '../../src/ui/world/models/engine.js';

it('an engine taken off the stand leaves the scene and disposes every shape it was made of', () => {
  const mount = new THREE.Group();
  const { group } = makeEngine({ layout: 'V6', valvetrain: 'dohc', turbo: true });
  mount.add(group);
  const held = new Set();
  group.traverse((o) => { if (o.geometry) { held.add(o.geometry); o.geometry.addEventListener('dispose', () => held.delete(o.geometry)); } });
  expect(held.size).toBeGreaterThan(20);
  discard(group);
  expect(mount.children).toHaveLength(0);
  expect(held.size).toBe(0);
  expect(() => discard(null)).not.toThrow();
});
