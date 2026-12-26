import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

// Exercise the isolated beacon factory, without loading WebGL, the page,
// the network, or any other project state. Three.js is deliberately stubbed.
const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const setupSource = source.match(/^let southLight;\nfunction setupSouthBeacon\(\)\{\n[\s\S]*?^\}\n(?=function tickSouthBeacon)/m)?.[0];
assert.ok(setupSource, 'Beacon factory must be present');

function harness() {
  const materials = [];
  const meshes = [];
  class ConeGeometry {
    constructor(...args) { this.args = args; }
    translate(...args) { this.translation = args; }
    rotateZ(value) { this.rotation = value; }
    getAttribute() { return { count: 3, getX: (i) => [0, 26.5, 53][i] }; }
    setAttribute(name, attribute) { this[name] = attribute; }
  }
  class BufferAttribute {
    constructor(data, size) { this.data = Array.from(data); this.size = size; }
  }
  class MeshBasicMaterial {
    constructor(options) {
      Object.assign(this, { opacity: 1 }, options);
      materials.push(this);
    }
  }
  class Mesh {
    constructor(geometry, material) {
      this.geometry = geometry;
      this.material = material;
      this.position = { set: (...coords) => { this.coords = coords; } };
    }
  }
  const THREE = { ConeGeometry, BufferAttribute, MeshBasicMaterial, Mesh,
    DoubleSide: 2, AdditiveBlending: 3 };
  const world = { add: (mesh) => meshes.push(mesh) };
  const { setupSouthBeacon } = runInNewContext(setupSource + '\n({ setupSouthBeacon })',
    { THREE, world }, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  return { setupSouthBeacon, materials, meshes };
}

test('beacon geometry, vertex alpha, position and material stay unchanged', () => {
  const { setupSouthBeacon, meshes, materials } = harness();
  setupSouthBeacon();
  const mesh = meshes[0];
  assert.equal(mesh.name, 'Light Isle · sweeping lens');
  assert.deepEqual(mesh.coords, [75, 47.6, 226]);
  assert.deepEqual(mesh.geometry.args, [3.8, 53, 32, 12, true]);
  assert.deepEqual(mesh.geometry.translation, [0, -26.5, 0]);
  assert.equal(mesh.geometry.rotation, Math.PI / 2);
  assert.equal(mesh.geometry.color.size, 4);
  assert.deepEqual(mesh.geometry.color.data, [1, 1, 1, 1, 1, 1, 1, 0.25, 1, 1, 1, 0]);
  assert.equal(materials.length, 1);
  assert.deepEqual(
    { ...mesh.material },
    { opacity: 1, color: 0xffd68b, vertexColors: true, transparent: true,
      depthWrite: false, side: 2, blending: 3 });
});

test('ten beacon rebuilds allocate one dedicated material and reset its opacity', () => {
  const { setupSouthBeacon, meshes, materials } = harness();
  let opacityReset = true;
  for (let i = 0; i < 10; i++) {
    if (i) meshes[i - 1].material.opacity = 0.115;
    setupSouthBeacon();
    opacityReset &&= meshes[i].material.opacity === 1;
  }
  assert.equal(meshes.length, 10);
  assert.equal(new Set(meshes.map((mesh) => mesh.geometry)).size, 10);
  assert.equal(opacityReset, true);
  assert.equal(materials.length, 1, 'Each rebuilt mesh must reuse the dedicated beacon material');
  assert.equal(new Set(meshes.map((mesh) => mesh.material)).size, 1);
});
