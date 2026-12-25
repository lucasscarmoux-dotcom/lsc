// Scanned metal surfaces (Poly Haven, CC0) shared by the lander and the sentinels.
import * as THREE from "three";

const cache = new Map<string, THREE.Texture>();
function tex(file: string, srgb: boolean, repeat: number) {
  const key = `${file}:${repeat}`;
  let t = cache.get(key);
  if (!t) {
    t = new THREE.TextureLoader().load(`/textures/${file}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(key, t);
  }
  return t;
}

/** A worn metal material. `kind` picks which scanned surface relief to use; the colour is flat. */
export function metal(kind: "hull" | "dark", color: number, repeat = 2, roughness = 0.55, metalness = 0.55) {
  return new THREE.MeshStandardMaterial({
    color,
    normalMap: tex(`${kind}_nor`, false, repeat),
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness,
    metalness,
  });
}
