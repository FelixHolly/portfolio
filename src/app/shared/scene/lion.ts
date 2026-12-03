import { Box3, Group, Mesh, MeshStandardMaterial, Object3D, Vector3 } from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Multiplied into the scanned texture colours to warm the stone and leave headroom for light. */
const STONE_TINT = 0xcbb893;
const TEXTURE_ANISOTROPY = 8;

/** Statue height in metres, the centre of its base, and its rotation about y in radians. */
export interface LionPlacement {
  height: number;
  at: readonly [x: number, y: number, z: number];
  yaw: number;
}

/**
 * Loads the Draco-compressed lion model and passes it to `onReady`, scaled and placed. Returns a
 * function that cancels the load and disposes of the decoder.
 */
export function loadLion(
  assets: { dracoPath: string; lionModel: string },
  placement: LionPlacement,
  onReady: (lion: Group) => void,
  onFail: () => void
): () => void {
  const draco = new DRACOLoader();
  draco.setDecoderPath(assets.dracoPath);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  let cancelled = false;

  loader.load(
    assets.lionModel,
    (gltf) => {
      if (cancelled) return;
      onReady(placeLion(gltf.scene, placement));
    },
    undefined,
    () => {
      if (!cancelled) onFail();
    }
  );

  return () => {
    cancelled = true;
    draco.dispose();
  };
}

/** Centres the model on its base, applies the stone material settings and wraps it in a group. */
function placeLion(model: Object3D, placement: LionPlacement): Group {
  const bounds = new Box3().setFromObject(model);
  const size = bounds.getSize(new Vector3());
  const centre = bounds.getCenter(new Vector3());
  model.position.set(-centre.x, -bounds.min.y, -centre.z);
  model.traverse((child) => {
    const mesh = child as Mesh<never, MeshStandardMaterial>;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.material.color.set(STONE_TINT);
    if (mesh.material.map) mesh.material.map.anisotropy = TEXTURE_ANISOTROPY;
    if (mesh.material.normalMap) mesh.material.normalMap.anisotropy = TEXTURE_ANISOTROPY;
  });

  const lion = new Group();
  lion.add(model);
  lion.scale.setScalar(placement.height / size.y);
  lion.position.set(...placement.at);
  lion.rotation.y = placement.yaw;
  return lion;
}
