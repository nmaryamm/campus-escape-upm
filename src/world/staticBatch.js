import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const REGION_METRES = 30; // objects this close together are joined, so far buildings can still be skipped

/** Materials that look the same get the same key. Live ones change while playing, so they stay separate. */
function materialKey(material) {
  if (material.userData.live) return material.uuid;
  const parts = [material.type];
  for (const [name, value] of Object.entries(material)) {
    if (name === 'uuid' || name === 'id' || name === 'name' || name === 'version') continue;
    if (value === null || ['number', 'string', 'boolean'].includes(typeof value)) parts.push(`${name}:${value}`);
    else if (value.isTexture) parts.push(`${name}:${value.uuid}`);
    else if (value.isColor) parts.push(`${name}:${value.getHexString()}`);
    else if (value.isVector2) parts.push(`${name}:${value.x},${value.y}`);
  }
  return parts.join('|');
}

/**
 * Joins furniture that never moves into a few large meshes.
 *
 * The rooms are made of thousands of small boxes, and drawing each one separately cut the frame
 * rate to a quarter. Anything that moves must have `userData.moving = true` on its group or mesh.
 */
export function batchStaticMeshes(parent, objects) {
  const batches = new Map();
  const inParent = new THREE.Matrix4();
  const centre = new THREE.Vector3();
  parent.updateMatrixWorld(true);
  const toParent = parent.matrixWorld.clone().invert();

  const collect = (object) => {
    if (object.userData.moving) return;
    object.children.forEach(collect);
    if (!object.isMesh || object.isInstancedMesh || !object.visible || Array.isArray(object.material)) return;

    inParent.multiplyMatrices(toParent, object.matrixWorld);
    centre.setFromMatrixPosition(inParent);
    const key = [
      Math.floor(centre.x / REGION_METRES),
      Math.floor(centre.z / REGION_METRES),
      object.castShadow,
      object.receiveShadow,
      object.renderOrder,
      materialKey(object.material),
    ].join('|');

    if (!batches.has(key)) batches.set(key, { sample: object, meshes: [], geometries: [] });
    const batch = batches.get(key);
    const source = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
    const geometry = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, source.getAttribute(name));
    batch.geometries.push(geometry.applyMatrix4(inParent));
    batch.meshes.push(object);
  };
  objects.forEach(collect);

  for (const { sample, meshes, geometries } of batches.values()) {
    if (meshes.length < 2) continue;
    const merged = new THREE.Mesh(mergeGeometries(geometries), sample.material);
    merged.castShadow = sample.castShadow;
    merged.receiveShadow = sample.receiveShadow;
    merged.renderOrder = sample.renderOrder;
    parent.add(merged);
    for (const mesh of meshes) {
      // Keep the lights and moving parts that hang from this mesh
      if (mesh.children.length > 0) {
        const holder = new THREE.Group();
        holder.position.copy(mesh.position);
        holder.quaternion.copy(mesh.quaternion);
        holder.scale.copy(mesh.scale);
        mesh.parent.add(holder);
        holder.add(...mesh.children);
      }
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
  }
}
