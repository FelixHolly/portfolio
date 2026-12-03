import {
  AdditiveBlending,
  Box3,
  Color,
  DoubleSide,
  MathUtils,
  Mesh,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { DOOR, DOOR_XS, ROTUNDA } from "./layout";
import { HighlightLevels, PieceTarget } from "./picking";

const GLOW_COLOR = 0xffc480;
const HALO_SIZE = 9.5;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 tint;
  uniform float strength;
  uniform float rising;
  varying vec2 vUv;
  void main() {
    float radial = 1.0 - clamp(distance(vUv, vec2(0.5)) * 2.0, 0.0, 1.0);
    float falloff = mix(radial * radial, mix(1.0, 0.12, vUv.y), rising);
    gl_FragColor = vec4(tint, falloff * strength);
    #include <colorspace_fragment>
  }
`;

/**
 * Additive warm glow on a plane: "pool" fades out radially, "rising" fades from the bottom up.
 * The falloff is computed per pixel because a gradient texture shows color banding up close.
 */
export function glowMaterial(shape: "pool" | "rising", strength = 0): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      tint: { value: new Color(GLOW_COLOR) },
      strength: { value: strength },
      rising: { value: shape === "rising" ? 1 : 0 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
}

/**
 * Painted light in the hall instead of extra lamps: a halo behind the statue, and a lit doorway
 * to Room I with light spilling onto the floor in front of it.
 */
export class RotundaAtmosphere {
  readonly objects: Object3D[] = [];
  private readonly halo = glowMaterial("pool");
  private readonly doorway = glowMaterial("rising");
  private readonly spill = glowMaterial("pool");

  constructor() {
    // On the hall's axis behind the statue, far enough from the curved wall not to intersect it
    const halo = new Mesh(new PlaneGeometry(HALO_SIZE, HALO_SIZE), this.halo);
    halo.rotation.y = Math.PI / 2;
    halo.position.set(ROTUNDA.x + ROTUNDA.radius - 2.6, 3.3, 0);

    const doorway = new Mesh(new PlaneGeometry(DOOR.width, DOOR.height), this.doorway);
    doorway.rotation.y = Math.PI / 2;
    doorway.position.set(DOOR_XS[0], DOOR.height / 2, 0);

    const spill = new Mesh(new PlaneGeometry(DOOR.width * 2.4, DOOR.width * 1.6), this.spill);
    spill.rotation.x = -Math.PI / 2;
    spill.rotation.z = Math.PI / 2;
    spill.position.set(DOOR_XS[0] - 1.8, 0.006, 0);

    this.objects.push(halo, doorway, spill);
  }

  /** `lionLevel` is the statue's light level (0 to 1); every glow fades out as `progress` grows. */
  update(progress: number, lionLevel: number): void {
    const atEntrance = MathUtils.clamp(1 - progress / 0.6, 0, 1);
    // Fully faded before the camera passes through the halo's plane
    this.setStrength(this.halo, 0.34 * lionLevel * MathUtils.clamp(1 - progress / 0.45, 0, 1));
    this.setStrength(this.doorway, 0.2 * atEntrance);
    this.setStrength(this.spill, 0.25 * atEntrance);
  }

  private setStrength(material: ShaderMaterial, strength: number): void {
    material.uniforms["strength"].value = strength;
  }
}

/** Glow on a pointed piece: peak strength, size relative to the piece, and gap in front of it. */
const POINTED_GLOW = { strength: 0.18, spread: 1.5, clear: 0.02 } as const;

/** Brightens the piece under the pointer, with one glow per stop, hidden until pointed at. */
export class PointedLight {
  readonly objects: Object3D[] = [];
  private readonly pools = new Map<number, Mesh<PlaneGeometry, ShaderMaterial>>();
  private readonly levels = new HighlightLevels();

  constructor(targets: readonly PieceTarget[]) {
    const boundsByStop = new Map<number, { box: Box3; round: boolean; endOn: boolean }>();
    for (const target of targets) {
      const existing = boundsByStop.get(target.stop);
      if (existing) {
        existing.box.union(target.box);
        continue;
      }
      boundsByStop.set(target.stop, {
        box: target.box.clone(),
        round: !!target.isRound,
        endOn: !!target.isViewedEndOn,
      });
    }

    for (const [stop, { box, round, endOn }] of boundsByStop) {
      const size = box.getSize(new Vector3());
      const centre = box.getCenter(new Vector3());
      const width = (round || endOn ? size.z : size.x) * POINTED_GLOW.spread;
      const pool = new Mesh(
        new PlaneGeometry(width, size.y * POINTED_GLOW.spread),
        glowMaterial("pool")
      );
      // Wall pieces get a glow facing the room. Round pieces face -x, towards the approaching
      // camera; end-on pieces face +x, towards the camera at the exit.
      if (round) {
        pool.rotation.y = -Math.PI / 2;
        pool.position.set(box.min.x - POINTED_GLOW.clear, centre.y, centre.z);
      } else if (endOn) {
        pool.rotation.y = Math.PI / 2;
        pool.position.set(box.max.x + POINTED_GLOW.clear, centre.y, centre.z);
      } else {
        pool.position.set(centre.x, centre.y, box.max.z + POINTED_GLOW.clear);
      }
      pool.visible = false;
      this.pools.set(stop, pool);
      this.objects.push(pool);
    }
  }

  point(stop: number | null): void {
    this.levels.point(stop);
  }

  /** Advances the fades; returns true while any glow is still brightening or dimming. */
  update(seconds: number): boolean {
    return this.levels.update(seconds, (stop, level) => {
      const pool = this.pools.get(stop);
      if (!pool) return;
      pool.visible = level > 0;
      pool.material.uniforms["strength"].value = POINTED_GLOW.strength * level;
    });
  }
}
