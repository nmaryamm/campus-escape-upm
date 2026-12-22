import * as THREE from 'three';

// Lights further away than the chosen ones fade out over this distance (metres), so nothing pops.
const FADE_METRES = 8;

/**
 * Lights the campus with a fixed number of real point lights.
 *
 * Three.js rebuilds every material when the number of lights changes, which froze the game
 * whenever an item with a light was picked up or the Phantom appeared. Here the lamps, items and
 * the Phantom keep their own PointLight only as a description, and a fixed set of real lights
 * copies whichever ones are nearest to the player.
 */
export function createLightPool(scene, size) {
  const sources = [];
  scene.updateMatrixWorld(true);
  scene.traverse((object) => {
    if (!object.isPointLight) return;
    object.layers.disableAll(); // the renderer skips it, so it never counts as a light
    sources.push({ light: object, position: new THREE.Vector3(), distance: 0 });
  });

  const pool = Array.from({ length: size }, () => {
    const light = new THREE.PointLight('#ffffff', 0);
    scene.add(light);
    return light;
  });

  const isOn = (light) => {
    if (light.intensity <= 0) return false;
    for (let node = light; node; node = node.parent) if (!node.visible) return false;
    return true;
  };

  const active = [];
  return function updateLightPool(focus) {
    active.length = 0;
    for (const source of sources) {
      if (!isOn(source.light)) continue;
      source.position.setFromMatrixPosition(source.light.matrixWorld);
      source.distance = source.position.distanceTo(focus);
      active.push(source);
    }
    active.sort((a, b) => a.distance - b.distance);
    const cutoff = active[size]?.distance ?? Infinity;

    pool.forEach((light, i) => {
      const source = active[i];
      if (!source) {
        light.intensity = 0;
        return;
      }
      light.position.copy(source.position);
      light.color.copy(source.light.color);
      light.distance = source.light.distance;
      light.decay = source.light.decay;
      light.intensity = source.light.intensity * Math.min(1, (cutoff - source.distance) / FADE_METRES);
    });
  };
}
