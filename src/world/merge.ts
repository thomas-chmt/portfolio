import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Regroupe les objets fixes par matériau et par quartier (bandes de 130 m) : bien moins d'appels de rendu,
 * et ce qui est hors champ reste ignoré. Les objets transparents, instanciés ou multi-matériaux sont laissés tels quels.
 */
export function mergeStatic(group: THREE.Group) {
  group.updateMatrixWorld(true)
  const lots = new Map<string, { list: THREE.Mesh[]; m: THREE.Material }>(), at = new THREE.Vector3()
  group.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || Array.isArray(mesh.material) || mesh.material.transparent) return
    const key = [mesh.material.uuid, Math.floor((mesh.getWorldPosition(at).z + 60) / 130), mesh.castShadow, mesh.receiveShadow].join()
    if (!lots.has(key)) lots.set(key, { list: [], m: mesh.material })
    lots.get(key)!.list.push(mesh)
  })
  for (const { list, m } of lots.values()) {
    if (list.length < 2) continue
    const parts = list.map((o) => {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name)
      return g.applyMatrix4(o.matrixWorld)
    })
    const one = new THREE.Mesh(mergeGeometries(parts)!, m)
    one.castShadow = list[0].castShadow; one.receiveShadow = list[0].receiveShadow
    for (const o of list) o.removeFromParent()
    group.add(one)
  }
  return group
}
