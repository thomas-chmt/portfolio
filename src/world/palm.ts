import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type P3 = [number, number, number]
/** Une palme : `a` direction, `len` longueur, `up` élan vers le haut. */
export function palmLeaf(a: number, len: number, up: number) {
  const v: number[] = [], n = 5, at = (k: number, s: number): P3 => {
    const r = k * len, y = up * k - 2.5 * k * k, w = Math.sin(Math.PI * Math.min(1, k * 0.86 + 0.12)) * 0.5
    return [0.95 + Math.cos(a) * r - Math.sin(a) * w * s, 5.5 + y - Math.abs(s) * 0.22, Math.sin(a) * r + Math.cos(a) * w * s]
  }
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const A = at(i / n, 0), B = at((i + 1) / n, 0), C = at(i / n, s), D = at((i + 1) / n, s); v.push(...A, ...B, ...C, ...B, ...D, ...C) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g
}
/** Le palmier de l'île et de Monaco : un tronc penché et deux étages de palmes. */
export function palmTree() {
  const curve = new THREE.CatmullRomCurve3([[0, -0.4, 0], [0.12, 1.8, 0], [0.42, 3.7, 0], [0.95, 5.5, 0]].map((p) => new THREE.Vector3(...(p as P3))))
  return {
    trunk: new THREE.TubeGeometry(curve, 8, 0.17, 6),
    crown: mergeGeometries([...Array.from({ length: 8 }, (_, i) => palmLeaf((i / 8) * Math.PI * 2, 2.9, 1.1)), ...Array.from({ length: 4 }, (_, i) => palmLeaf((i / 4) * Math.PI * 2 + 0.4, 2, 2))])!,
  }
}
