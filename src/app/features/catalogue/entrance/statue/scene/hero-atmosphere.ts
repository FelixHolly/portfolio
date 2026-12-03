import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  MathUtils,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";

const WARM_COLOR = 0xffc480;
const PALE_COLOR = 0xfff0d8;

/**
 * A slanted column of light. `top` and `bottom` are [y, z] in metres, +z being the camera's right;
 * `width` is the width at the bottom and `topScale` the width at the top as a fraction of it.
 */
interface LightColumn {
  top: readonly [y: number, z: number];
  bottom: readonly [y: number, z: number];
  width: number;
  topScale: number;
}

/** Glow behind the statue: size, distance behind it and centre height in metres, and opacity. */
const HALO = { size: 8, behind: 3, y: 3.1, strength: 0.34 } as const;
/**
 * Light shaft from the upper left, matching the key light; this also keeps it clear of the text
 * above the statue. `behind` is its distance behind the statue in metres.
 */
export const SHAFT = {
  top: [7.4, -4],
  bottom: [2.9, 0.3],
  width: 2.2,
  topScale: 0.5,
  behind: 1.2,
  strength: 0.09,
} as const;
/**
 * Dust column in metres. `fallSpeed` is in metres per second; `ahead` and `behind` bound the
 * x offset of each mote in front of and behind the statue's centre.
 */
export const MOTES = {
  top: [4.9, -0.7],
  bottom: [1.5, 0.25],
  width: 3.8,
  topScale: 0.7,
  count: 52,
  fallSpeed: 0.016,
  ahead: 0.7,
  behind: 2.4,
  strength: 0.6,
} as const;
/** Seconds without user input after which the dust fades out. */
export const MOTE_IDLE_AFTER_S = 60;
/** Duration of the dust fade-out, in seconds. */
export const MOTE_FADE_OUT_S = 4;
/** Duration of the dust fade-in, in seconds. */
const MOTE_FADE_IN_S = 1.5;
/** Fall speed as a fraction of the column length per second. */
const MOTE_FALL_RATE =
  MOTES.fallSpeed / Math.hypot(MOTES.top[0] - MOTES.bottom[0], MOTES.top[1] - MOTES.bottom[1]);

/** World positions of a column's top and bottom at depth `x`. The camera looks along +x. */
function columnEndpoints(column: LightColumn, x: number): [top: Vector3, bottom: Vector3] {
  return [new Vector3(x, ...column.top), new Vector3(x, ...column.bottom)];
}

const PLANE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HALO_FRAGMENT = /* glsl */ `
  uniform vec3 tint;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    float round = 1.0 - clamp(distance(vUv, vec2(0.5)) * 2.0, 0.0, 1.0);
    gl_FragColor = vec4(tint, round * round * strength);
    #include <colorspace_fragment>
  }
`;

const SHAFT_FRAGMENT = /* glsl */ `
  uniform vec3 tint;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    // Narrow at the top and wide at the bottom; both ends fade out slowly so neither shows an edge
    float across = abs(vUv.x - 0.5) * 2.0 / mix(1.0, ${SHAFT.topScale.toFixed(2)}, vUv.y);
    float body = 1.0 - smoothstep(0.0, 1.0, across);
    float along = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
    gl_FragColor = vec4(tint, body * body * along * strength);
    #include <colorspace_fragment>
  }
`;

const MOTE_VERTEX = /* glsl */ `
  uniform float time;
  uniform float level;
  uniform float halfHeight;
  uniform float ceiling;
  uniform vec3 top;
  uniform vec3 fall;
  uniform vec3 side;
  attribute vec4 mote;
  attribute vec3 trait;
  varying float vLight;
  void main() {
    float t = time * trait.y + mote.w;
    // Each mote falls the length of the column and wraps to the top; it fades out near both ends
    // so the wrap is not visible
    float sunk = fract(mote.x + time * trait.y * ${MOTE_FALL_RATE.toFixed(5)});
    float reach = mix(${MOTES.topScale.toFixed(2)}, 1.0, sunk) * ${(MOTES.width / 2).toFixed(2)};
    vec3 drifted = top + fall * sunk + side * (mote.y * reach) + vec3(mote.z, 0.0, 0.0)
      + vec3(sin(t * 0.61) * 0.11, sin(t * 0.43) * 0.05, cos(t * 0.37) * 0.11);
    vec4 seen = modelViewMatrix * vec4(drifted, 1.0);
    gl_Position = projectionMatrix * seen;
    gl_PointSize = max(trait.x * halfHeight * projectionMatrix[1][1] / -seen.z, 3.0);
    float turning = smoothstep(0.0, 0.12, sunk) * (1.0 - smoothstep(0.84, 1.0, sunk));
    float underCeiling = 1.0 - smoothstep(ceiling - 0.08, ceiling, gl_Position.y / gl_Position.w);
    vLight = trait.z * level * turning * underCeiling * (0.7 + 0.3 * sin(t * 1.7));
  }
`;

const MOTE_FRAGMENT = /* glsl */ `
  uniform vec3 tint;
  varying float vLight;
  void main() {
    float soft = 1.0 - clamp(length(gl_PointCoord - 0.5) * 2.0, 0.0, 1.0);
    gl_FragColor = vec4(tint, soft * soft * vLight);
    #include <colorspace_fragment>
  }
`;

function createLightMaterial(fragmentShader: string, color: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { tint: { value: new Color(color) }, strength: { value: 0 } },
    vertexShader: PLANE_VERTEX,
    fragmentShader,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
}

/**
 * Light faked with additive planes, as in the gallery hall: a warm halo behind the statue and a
 * pale shaft from above. Both face the camera, which never orbits far enough to see them edge-on.
 */
export class PaintedLight {
  readonly objects: Mesh<PlaneGeometry, ShaderMaterial>[];
  private readonly haloMaterial = createLightMaterial(HALO_FRAGMENT, WARM_COLOR);
  private readonly shaftMaterial = createLightMaterial(SHAFT_FRAGMENT, PALE_COLOR);

  constructor() {
    const halo = new Mesh(new PlaneGeometry(HALO.size, HALO.size), this.haloMaterial);
    halo.rotation.y = -Math.PI / 2;
    halo.position.set(HALO.behind, HALO.y, 0);

    const [top, bottom] = columnEndpoints(SHAFT, SHAFT.behind);
    const shaftGeometry = new PlaneGeometry(SHAFT.width, top.distanceTo(bottom));
    const shaft = new Mesh(shaftGeometry, this.shaftMaterial);
    shaft.rotation.y = -Math.PI / 2;
    shaft.rotation.z = Math.atan2(bottom.z - top.z, top.y - bottom.y);
    shaft.position.copy(top).add(bottom).multiplyScalar(0.5);

    this.objects = [halo, shaft];
  }

  /** Scales both planes by the statue's light level (1 = fully lit). */
  setLevel(level: number): void {
    this.haloMaterial.uniforms["strength"].value = HALO.strength * level;
    this.shaftMaterial.uniforms["strength"].value = SHAFT.strength * level;
  }
}

/** Deterministic linear congruential generator, so specs and screenshots are reproducible. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/**
 * Advances the dust opacity (0 to 1) by `deltaSeconds`: it fades in while the user is active and
 * fades out after `MOTE_IDLE_AFTER_S` seconds without input.
 */
export function stepMoteOpacity(
  opacity: number,
  idleSeconds: number,
  deltaSeconds: number
): number {
  const step =
    idleSeconds < MOTE_IDLE_AFTER_S
      ? deltaSeconds / MOTE_FADE_IN_S
      : -deltaSeconds / MOTE_FADE_OUT_S;
  return MathUtils.clamp(opacity + step, 0, 1);
}

/**
 * Dust particles in the light around the statue. Once faded out they request no frames, so an
 * idle entrance stops rendering.
 */
export class Motes {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private time = 0;
  private idleSeconds = 0;
  private opacity = 0;

  constructor() {
    const random = seededRandom(11);
    const motes = new Float32Array(MOTES.count * 4);
    const traits = new Float32Array(MOTES.count * 3);
    for (let index = 0; index < MOTES.count; index++) {
      const axisOffset = Math.sqrt(random()) * (random() < 0.5 ? -1 : 1);
      // mote: start position along the column, offset from its axis, x offset and phase
      motes.set(
        [random(), axisOffset, MathUtils.lerp(-MOTES.ahead, MOTES.behind, random()), random() * 40],
        index * 4
      );
      // trait: size in metres, speed factor, and brightness, which falls off away from the axis
      traits.set(
        [
          MathUtils.lerp(0.024, 0.06, random()),
          MathUtils.lerp(0.6, 1.2, random()),
          1 - 0.7 * axisOffset * axisOffset,
        ],
        index * 3
      );
    }

    const geometry = new BufferGeometry();
    // The shader positions every mote, but three.js only draws geometry with a position attribute
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(MOTES.count * 3), 3));
    geometry.setAttribute("mote", new BufferAttribute(motes, 4));
    geometry.setAttribute("trait", new BufferAttribute(traits, 3));

    const [top, bottom] = columnEndpoints(MOTES, 0);
    this.points = new Points(
      geometry,
      new ShaderMaterial({
        uniforms: {
          tint: { value: new Color(PALE_COLOR).multiplyScalar(MOTES.strength) },
          time: { value: 0 },
          level: { value: 0 },
          halfHeight: { value: 400 },
          ceiling: { value: 1 },
          top: { value: top },
          fall: { value: bottom.clone().sub(top) },
          side: { value: new Vector3(0, top.z - bottom.z, bottom.y - top.y).normalize() },
        },
        vertexShader: MOTE_VERTEX,
        fragmentShader: MOTE_FRAGMENT,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      })
    );
    const size = new Vector2();
    this.points.onBeforeRender = (renderer) => {
      this.points.material.uniforms["halfHeight"].value = renderer.getDrawingBufferSize(size).y / 2;
    };
    // The shader moves the points far from their geometry positions, so culling would be wrong
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  /** Call on user input (pointer move or scroll) to keep the dust visible. */
  resetIdleTime(): void {
    this.idleSeconds = 0;
  }

  /** Hides dust above `fraction` of the canvas height from the top, where text overlaps it. */
  setCeiling(fraction: number): void {
    this.points.material.uniforms["ceiling"].value = 1 - 2 * fraction;
  }

  /**
   * Advances the animation by `seconds` at the statue's light `level` (1 = fully lit). Returns true
   * while the dust still needs frames.
   */
  update(seconds: number, level: number): boolean {
    this.time += seconds;
    this.idleSeconds += seconds;
    this.opacity = stepMoteOpacity(this.opacity, this.idleSeconds, seconds);
    this.points.visible = this.opacity > 0 && level > 0;
    this.points.material.uniforms["time"].value = this.time;
    this.points.material.uniforms["level"].value = this.opacity * level;
    return this.opacity > 0;
  }
}
