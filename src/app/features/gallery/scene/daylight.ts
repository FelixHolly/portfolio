import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  MathUtils,
  Mesh,
  Object3D,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
} from "three";
import { wells } from "./ceilings";
import {
  CORNICE,
  dadoHeight,
  DOME,
  DOOR,
  DOOR_CASING,
  DOOR_XS,
  END_WINDOW,
  HALF_DEPTH,
  LAYLIGHT,
  ROTUNDA,
  RoomSpan,
  roomSpans,
  WALL_HEIGHT,
} from "./layout";
import { Point } from "./stonework";

/** Daylight color: pale, slightly cooler than the lamps. */
const DAYLIGHT_COLOR = 0xe4e7ee;

const WASH_VERTEX = /* glsl */ `
  #include <fog_pars_vertex>
  attribute vec2 wash;
  varying vec2 vUv;
  varying vec2 vWash;
  void main() {
    vUv = uv;
    vWash = wash;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

// Fades out with the fog so that a distant room's light does not glow through it. The falloff is
// computed per pixel because a gradient texture would show banding on walls this dark.
const WASH_FRAGMENT = /* glsl */ `
  #include <fog_pars_fragment>
  uniform vec3 tint;
  varying vec2 vUv;
  varying vec2 vWash;
  void main() {
    float across = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
    float ends = smoothstep(0.0, vWash.y, vUv.x) * smoothstep(0.0, vWash.y, 1.0 - vUv.x);
    float light = vWash.x * across * across * ends;
    #ifdef USE_FOG
      light *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor = vec4(tint, light);
    #include <colorspace_fragment>
  }
`;

/** Distance of painted light from the surface it lies on. */
const SURFACE_OFFSET = 0.005;
/**
 * Peak strength of light from above: on the walls, on the floor under laylights, through doors,
 * in front of the end window, and under the dome.
 */
export const TOP_LIGHT = { wall: 0.12, floor: 0.14, door: 0.15, window: 0.16, hall: 0.1 } as const;
/** How far a floor pool extends past the laylight above it. */
const POOL_SPREAD = 1.3;
/** Light through a door: extent before and past the door, and half width relative to the door. */
const DOOR_POOL = { before: 3.4, past: 1, half: 1.24 } as const;
/** Light in front of the end window: depth into the room, and half width. */
const WINDOW_POOL = { reach: 3.6, half: END_WINDOW.width } as const;
/** Half size of the square pool under the dome's oculus. */
const DOME_POOL_HALF_SIZE = 3;

/** Collects patches of painted light; `a`-`b` and `d`-`c` are a patch's two long edges. */
class Wash {
  private readonly positions: number[] = [];
  private readonly uvs: number[] = [];
  private readonly washes: number[] = [];

  /**
   * `soft` is the fraction of the length over which the patch fades in at each end; `rows` is the
   * part of the across profile (0 to 1) that it covers.
   */
  patch(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    strength: number,
    soft: number,
    rows: readonly [number, number] = [0, 1]
  ): void {
    const vertices: [Point, number, number][] = [
      [a, 0, rows[0]],
      [b, 1, rows[0]],
      [c, 1, rows[1]],
      [d, 0, rows[1]],
    ];
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const [point, u, v] = vertices[index];
      this.positions.push(...point);
      this.uvs.push(u, v);
      this.washes.push(strength, soft);
    }
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("wash", new Float32BufferAttribute(this.washes, 2));
    return geometry;
  }
}

function addFloorPool(
  wash: Wash,
  fromX: number,
  toX: number,
  halfZ: number,
  strength: number,
  soft: number
): void {
  const y = SURFACE_OFFSET;
  wash.patch(
    [fromX, y, halfZ],
    [toX, y, halfZ],
    [toX, y, -halfZ],
    [fromX, y, -halfZ],
    strength,
    soft
  );
}

function addWallWashes(wash: Wash, span: RoomSpan): void {
  const { from, to } = span;
  const [foot, head] = [dadoHeight(span), WALL_HEIGHT - CORNICE.drop - 0.02];
  // Starting the profile at 0.24 puts its peak about a third of the way up, at picture height
  const rows = [0.24, 1] as const;
  const doorClearance = DOOR.width / 2 + DOOR_CASING.width + 0.12;

  for (const side of [-1, 1]) {
    const z = side * (HALF_DEPTH - SURFACE_OFFSET);
    const [left, right] = side < 0 ? [from, to] : [to, from];
    wash.patch(
      [left, foot, z],
      [right, foot, z],
      [right, head, z],
      [left, head, z],
      TOP_LIGHT.wall,
      0.12,
      rows
    );
  }
  const endWalls = [
    [from + SURFACE_OFFSET, 1],
    [to - SURFACE_OFFSET, -1],
  ] as const;
  for (const [x, faces] of endWalls) {
    for (const side of [-1, 1]) {
      const [near, far] = [side * doorClearance, side * HALF_DEPTH];
      const [left, right] = side * faces < 0 ? [near, far] : [far, near];
      wash.patch(
        [x, foot, left],
        [x, foot, right],
        [x, head, right],
        [x, head, left],
        TOP_LIGHT.wall,
        0.3,
        rows
      );
    }
  }
}

/** All static painted daylight as one mesh, so that it costs a single draw call. */
export function buildTopLight(): Mesh<BufferGeometry, ShaderMaterial> {
  const wash = new Wash();

  for (const span of roomSpans()) {
    addWallWashes(wash, span);
    for (const well of wells(span)) {
      // Clamped to the room so that the pool does not spill into the next one
      const from = Math.max(well.from - POOL_SPREAD, span.from);
      const to = Math.min(well.to + POOL_SPREAD, span.to);
      const soft = Math.min((POOL_SPREAD * 2) / (to - from), 0.5);
      addFloorPool(wash, from, to, LAYLIGHT.halfWidth + POOL_SPREAD, TOP_LIGHT.floor, soft);
    }
    if (span.feature === "window") {
      const { reach, half } = WINDOW_POOL;
      addFloorPool(wash, span.to - reach, span.to, half, TOP_LIGHT.window, 0.5);
    }
  }
  // Light from the brighter next room falls on the floor in front of each door
  for (const x of DOOR_XS) {
    const halfZ = (DOOR.width / 2) * DOOR_POOL.half;
    addFloorPool(wash, x - DOOR_POOL.before, x + DOOR_POOL.past, halfZ, TOP_LIGHT.door, 0.5);
  }
  addFloorPool(
    wash,
    ROTUNDA.x - DOME_POOL_HALF_SIZE,
    ROTUNDA.x + DOME_POOL_HALF_SIZE,
    DOME_POOL_HALF_SIZE,
    TOP_LIGHT.hall,
    0.5
  );

  const material = new ShaderMaterial({
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      tint: { value: new Color(DAYLIGHT_COLOR) },
    },
    vertexShader: WASH_VERTEX,
    fragmentShader: WASH_FRAGMENT,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const mesh = new Mesh(wash.geometry(), material);
  // After the painted shade, and before the furniture's contact shadows so that they darken it
  mesh.renderOrder = -0.5;
  mesh.name = "top-light";
  return mesh;
}

/**
 * The light shaft from the oculus: radius at the floor, and strength at full statue light. It
 * thins to `thin` between the heights in `thinsOver`, behind the HTML title above the statue.
 */
export const SHAFT = {
  foot: 2.6,
  strength: 0.13,
  thin: 0.44,
  thinsOver: [2, 4.2],
  /** Height over which it fades in from the floor. */
  lands: 0.5,
  /** Share of the light added by the front face; the back face adds the rest. */
  near: 0.3,
  /** Progress range, in stops, over which it fades out as the camera leaves the hall. */
  leaves: [0.5, 0.85],
} as const;

const SHAFT_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/** Formats a number as a GLSL float literal with three decimals, for interpolation into shaders. */
export const glslFloat = (value: number) => value.toFixed(3);

// Analytic in-scattering: intersects the view ray with the cone and integrates 1 - r^2 / R^2
// along the chord. The back face adds most, so the statue inside occludes it and keeps its darks.
const SHAFT_FRAGMENT = /* glsl */ `
  uniform vec3 tint;
  uniform float strength;
  uniform vec3 foot;
  uniform vec3 shape;
  varying vec3 vWorld;
  void main() {
    vec3 from = cameraPosition - foot;
    vec3 ray = normalize(vWorld - cameraPosition);
    float narrows = (shape.x - shape.y) / shape.z;
    float here = shape.x - narrows * from.y;
    float a = dot(ray.xz, ray.xz) - narrows * narrows * ray.y * ray.y;
    float b = dot(from.xz, ray.xz) + narrows * ray.y * here;
    float c = dot(from.xz, from.xz) - here * here;
    float inside = b * b - a * c;
    float light = 0.0;
    if (inside > 0.0 && a > 0.0) {
      float climb = abs(ray.y) < 0.0001 ? 0.0001 : ray.y;
      float low = -from.y / climb;
      float high = (shape.z - from.y) / climb;
      float near = max(max((-b - sqrt(inside)) / a, min(low, high)), 0.0);
      float far = min((-b + sqrt(inside)) / a, max(low, high));
      if (far > near) {
        float height = from.y + ray.y * (near + far) * 0.5;
        float radius = shape.x - narrows * height;
        float cylinder = dot(ray.xz, ray.xz);
        float middle = dot(from.xz, ray.xz);
        float gone = (
          cylinder * (far * far * far - near * near * near) / 3.0
          + middle * (far * far - near * near)
          + dot(from.xz, from.xz) * (far - near)
        ) / (radius * radius);
        float through = max(far - near - gone, 0.0);
        float haze = mix(
          1.0,
          ${glslFloat(SHAFT.thin)},
          smoothstep(${glslFloat(SHAFT.thinsOver[0])}, ${glslFloat(SHAFT.thinsOver[1])}, height)
        ) * smoothstep(0.0, ${glslFloat(SHAFT.lands)}, height);
        // The back face fades in with height, or its rim would show as an edge on the floor
        float skin = gl_FrontFacing
          ? ${glslFloat(SHAFT.near)}
          : ${glslFloat(1 - SHAFT.near)} * smoothstep(0.0, ${glslFloat(SHAFT.lands)}, vWorld.y);
        light = skin * strength * through * haze;
      }
    }
    gl_FragColor = vec4(tint, light);
    #include <colorspace_fragment>
  }
`;

/**
 * Shaft visibility (0 to 1): rises with the statue's lights and fades out before Room I. Always 0
 * when costly effects are not allowed.
 */
export function shaftLevel(
  progress: number,
  lionLevel: number,
  allowsCostlyEffects: boolean
): number {
  if (!allowsCostlyEffects) return 0;
  const [from, by] = SHAFT.leaves;
  return MathUtils.clamp(lionLevel, 0, 1) * MathUtils.clamp((by - progress) / (by - from), 0, 1);
}

/** Painted daylight: the static room wash, and the hall's light shaft, which costs more to draw. */
export class Daylight {
  readonly objects: Object3D[] = [];
  private readonly shaft: Mesh<CylinderGeometry, ShaderMaterial>;

  constructor() {
    const top = ROTUNDA.height;
    this.shaft = new Mesh(
      new CylinderGeometry(DOME.oculus, SHAFT.foot, top, 48, 1, true),
      new ShaderMaterial({
        uniforms: {
          tint: { value: new Color(DAYLIGHT_COLOR) },
          strength: { value: 0 },
          foot: { value: new Vector3(ROTUNDA.x, 0, 0) },
          shape: { value: new Vector3(SHAFT.foot, DOME.oculus, top) },
        },
        vertexShader: SHAFT_VERTEX,
        fragmentShader: SHAFT_FRAGMENT,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
        // Both faces in one pass; with additive blending their order does not matter
        forceSinglePass: true,
      })
    );
    this.shaft.position.set(ROTUNDA.x, top / 2, 0);
    this.shaft.name = "shaft";
    this.shaft.visible = false;
    this.objects.push(buildTopLight(), this.shaft);
  }

  /** `lionLevel` is the statue's light level (0 to 1). */
  update(progress: number, lionLevel: number, allowsCostlyEffects: boolean): void {
    const level = shaftLevel(progress, lionLevel, allowsCostlyEffects);
    this.shaft.visible = level > 0;
    this.shaft.material.uniforms["strength"].value = SHAFT.strength * level;
  }
}
