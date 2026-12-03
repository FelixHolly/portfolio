import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  MathUtils,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";
import { ROTUNDA } from "./layout";

export const DUST = {
  motes: 44,
  /** Progress, in stops, at which the dust has faded out completely. */
  thinsBy: 0.4,
  /** Idle seconds before the dust settles. */
  idleAfter: 60,
  /** Fade-out time in seconds when the dust settles. */
  settles: 4,
  /** Fade-in time in seconds when activity resumes. */
  wakes: 1.5,
  /** Camera distance in metres at which a mote is invisible. */
  near: 0.6,
  /** Camera distance in metres from which a mote is fully visible. */
  clear: 2,
} as const;
/** Mote fall speed in metres per second, and the height of the loop it repeats around its spot. */
export const FALL = { rate: 0.014, drop: 0.6 } as const;
/** The statue's key light as placed in `lights.ts`; the motes are scattered inside its cone. */
const KEY_LIGHT_BEAM = {
  from: [ROTUNDA.x - 4.4, 6.6, -3.6],
  to: [ROTUNDA.x, 2.5, 0],
  angle: 0.44,
  near: 0.58,
  far: 1.04,
  fill: 0.55,
} as const;
const MOTE_COLOR = 0xffd9a0;
const MOTE_BRIGHTNESS = 0.42;

const VERTEX = /* glsl */ `
  uniform float time;
  uniform float level;
  uniform float halfHeight;
  attribute vec4 mote;
  varying float vLight;
  void main() {
    float t = time * mote.w + mote.x;
    // Each mote loops over a short fall; falling forever would sink the cloud below the floor
    float fallen = fract(t * ${(FALL.rate / FALL.drop).toFixed(5)});
    vec3 drifted = position + vec3(
      sin(t * 0.61) * 0.11,
      sin(t * 0.43) * 0.05 + (0.5 - fallen) * ${FALL.drop.toFixed(2)},
      cos(t * 0.37) * 0.11
    );
    vec4 seen = modelViewMatrix * vec4(drifted, 1.0);
    gl_Position = projectionMatrix * seen;
    gl_PointSize = max(mote.y * halfHeight * projectionMatrix[1][1] / -seen.z, 3.0);
    // Fades out near the camera, where the point sprite would grow into a blob
    float clearOfCamera = smoothstep(${DUST.near.toFixed(2)}, ${DUST.clear.toFixed(2)}, -seen.z);
    // Faded at both ends of the loop, so the jump back to the top is not visible
    float midFall = smoothstep(0.0, 0.1, fallen) * (1.0 - smoothstep(0.9, 1.0, fallen));
    vLight = mote.z * level * clearOfCamera * midFall * (0.7 + 0.3 * sin(t * 1.7));
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 tint;
  varying float vLight;
  void main() {
    float soft = 1.0 - clamp(length(gl_PointCoord - 0.5) * 2.0, 0.0, 1.0);
    gl_FragColor = vec4(tint, soft * soft * vLight);
    #include <colorspace_fragment>
  }
`;

/** Deterministic linear congruential generator in [0, 1), so the motes are the same every load. */
function seededLcg(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function buildMoteGeometry(): BufferGeometry {
  const random = seededLcg(7);
  const from = new Vector3(...KEY_LIGHT_BEAM.from);
  const axis = new Vector3(...KEY_LIGHT_BEAM.to).sub(from);
  const length = axis.length();
  axis.normalize();
  const side = new Vector3(0, 1, 0).cross(axis).normalize();
  const up = axis.clone().cross(side);
  const positions = new Float32Array(DUST.motes * 3);
  const moteData = new Float32Array(DUST.motes * 4);

  for (let index = 0; index < DUST.motes; index++) {
    const reach = length * MathUtils.lerp(KEY_LIGHT_BEAM.near, KEY_LIGHT_BEAM.far, random());
    const radialShare = Math.sqrt(random());
    const radius = reach * Math.tan(KEY_LIGHT_BEAM.angle) * KEY_LIGHT_BEAM.fill * radialShare;
    const turn = random() * Math.PI * 2;
    from
      .clone()
      .addScaledVector(axis, reach)
      .addScaledVector(side, Math.cos(turn) * radius)
      .addScaledVector(up, Math.sin(turn) * radius)
      .toArray(positions, index * 3);
    // Phase, size in metres, brightness (dimmer towards the cone's edge), and speed factor
    moteData.set(
      [
        random() * 40,
        MathUtils.lerp(0.02, 0.05, random()),
        1 - 0.7 * radialShare * radialShare,
        MathUtils.lerp(0.6, 1.2, random()),
      ],
      index * 4
    );
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("mote", new BufferAttribute(moteData, 4));
  return geometry;
}

export interface DustConditions {
  /** How far the statue's lights have risen, 0 to 1. */
  rise: number;
  /** Camera position on the route, in stops. */
  progress: number;
  /** Visibility factor from user activity (0 to 1); see `dustPresence`. */
  presence: number;
  reducedMotion: boolean;
  /** False on lower quality tiers. */
  allowsCostlyEffects: boolean;
}

/** Dust visibility (0 to 1): rises with the statue's lights and fades as the camera moves away. */
export function dustLevel({
  rise,
  progress,
  presence,
  reducedMotion,
  allowsCostlyEffects,
}: DustConditions): number {
  if (reducedMotion || !allowsCostlyEffects) return 0;
  const atEntrance = MathUtils.clamp(1 - progress / DUST.thinsBy, 0, 1);
  return MathUtils.clamp(rise, 0, 1) * atEntrance * MathUtils.clamp(presence, 0, 1);
}

/** Advances `presence` by `seconds`: it fades out once `idle` passes `DUST.idleAfter`, else in. */
export function dustPresence(presence: number, idle: number, seconds: number): number {
  const step = idle < DUST.idleAfter ? seconds / DUST.wakes : -seconds / DUST.settles;
  return MathUtils.clamp(presence + step, 0, 1);
}

/**
 * Dust motes in the statue's key light while the user is active near the entrance. Settled or out
 * of range, it requests no frames, so an idle scene stops rendering.
 */
export class Dust {
  readonly objects: Points<BufferGeometry, ShaderMaterial>[] = [];
  /** The statue's light level on the first update, before its lights rise. */
  private initialLionLevel?: number;
  private time = 0;
  private idle = 0;
  private presence = 1;

  /** With `reducedMotion` no dust is created at all. */
  constructor(private readonly reducedMotion: boolean) {
    if (reducedMotion) return;

    const points = new Points(
      buildMoteGeometry(),
      new ShaderMaterial({
        uniforms: {
          tint: { value: new Color(MOTE_COLOR).multiplyScalar(MOTE_BRIGHTNESS) },
          time: { value: 0 },
          level: { value: 0 },
          halfHeight: { value: 400 },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      })
    );
    const size = new Vector2();
    points.onBeforeRender = (renderer) => {
      points.material.uniforms["halfHeight"].value = renderer.getDrawingBufferSize(size).y / 2;
    };
    points.visible = false;
    this.objects.push(points);
  }

  /** Resets the idle time; call on pointer movement, scroll or key press. */
  resetIdle(): void {
    this.idle = 0;
  }

  /**
   * `lionLevel` is the statue's light level. Returns true while the dust needs more frames.
   */
  update(
    seconds: number,
    progress: number,
    lionLevel: number,
    allowsCostlyEffects: boolean
  ): boolean {
    const [points] = this.objects;
    if (!points) return false;
    const initial = (this.initialLionLevel ??= lionLevel);
    const rise = (lionLevel - initial) / Math.max(1 - initial, 0.0001);
    const conditions = {
      rise,
      progress,
      reducedMotion: this.reducedMotion,
      allowsCostlyEffects,
    };
    // Out of range nothing advances, so idle time only counts near the entrance
    if (dustLevel({ ...conditions, presence: 1 }) <= 0) {
      points.visible = false;
      return false;
    }

    this.time += seconds;
    this.idle += seconds;
    this.presence = dustPresence(this.presence, this.idle, seconds);
    const level = dustLevel({ ...conditions, presence: this.presence });
    points.visible = level > 0;
    points.material.uniforms["time"].value = this.time;
    points.material.uniforms["level"].value = level;
    return level > 0;
  }

  dispose(): void {
    for (const points of this.objects) {
      points.geometry.dispose();
      points.material.dispose();
    }
  }
}
