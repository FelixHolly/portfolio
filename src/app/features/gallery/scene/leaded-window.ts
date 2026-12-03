import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
} from "three";
import { ContributionYear } from "../contributions/contribution-year";
import { Palette } from "./building";
import { letteredBoard } from "./exhibits";
import { PANE_COLORS, panes, UNGLAZED } from "./glazing";
import { DOOR, END_WALL_X, END_WINDOW, WALL_THICKNESS } from "./layout";
import { APRON } from "./rooms";
import { leadedGlassTexture, paintLeadedGlass, plaqueTexture } from "./textures";

const END_WALL_FACE_X = END_WALL_X - WALL_THICKNESS / 2;
/** Distance of the leaded glass in front of the back of the recess, clear of the plain panes. */
const GLASS_OFFSET = 0.014;
/**
 * Window light on the floor: sun elevation (radians), height above the floor, strength at the
 * window's foot, and the fraction of it left where the window's head falls.
 */
export const WINDOW_LIGHT = { sun: 0.58, off: 0.006, strength: 0.27, far: 0.55 } as const;
/** Texture LOD bias of the floor light at its near and far ends; each step halves the detail. */
const LIGHT_BLUR_LOD = { near: 4.2, far: 5.2 } as const;
/**
 * Plaque on the apron below the sill: size, offset from the wall, and a reduced brightness, as it
 * sits in the window's shade under the HTML room title.
 */
export const WINDOW_PLAQUE = { width: 0.9, height: 0.38, off: 0.022, shade: 0.45 } as const;

/** Leaded glass inside the window frame: x position, half width, and bottom and top heights. */
export function glassBounds(): { x: number; halfWidth: number; foot: number; head: number } {
  const { width, sill, recess, bar } = END_WINDOW;
  return {
    x: END_WALL_FACE_X + recess - GLASS_OFFSET,
    halfWidth: width / 2 - bar,
    foot: sill + bar,
    head: DOOR.height - bar,
  };
}

/** x positions where light through the glass meets the floor, from its foot (`near`) and head. */
export function lightReach(): { near: number; far: number } {
  const { x, foot, head } = glassBounds();
  const run = 1 / Math.tan(WINDOW_LIGHT.sun);
  return { near: x - foot * run, far: x - head * run };
}

const LIGHT_VERTEX = /* glsl */ `
  #include <fog_pars_vertex>
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const glslFloat = (value: number) => value.toFixed(3);

// Projects the glass texture, blurrier and fainter with distance from the window and soft at the
// edges. It fades out with the fog like the other painted light.
const LIGHT_FRAGMENT = /* glsl */ `
  #include <fog_pars_fragment>
  uniform sampler2D map;
  varying vec2 vUv;
  void main() {
    float bias = mix(${glslFloat(LIGHT_BLUR_LOD.near)}, ${glslFloat(LIGHT_BLUR_LOD.far)}, vUv.y);
    vec3 glass = texture2D(map, vUv, bias).rgb;
    float sides = smoothstep(0.0, 0.1, vUv.x) * smoothstep(0.0, 0.1, 1.0 - vUv.x);
    float ends = smoothstep(0.0, 0.08, vUv.y) * smoothstep(0.0, 0.16, 1.0 - vUv.y);
    float falloff = mix(1.0, ${glslFloat(WINDOW_LIGHT.far)}, vUv.y);
    float light = ${glslFloat(WINDOW_LIGHT.strength)} * falloff * sides * ends;
    #ifdef USE_FOG
      light *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor = vec4(glass, light);
    #include <colorspace_fragment>
  }
`;

/** Floor patch lit through the glass: the window's foot maps to its near end, the head to far. */
function buildFloorLightGeometry(): BufferGeometry {
  const { halfWidth } = glassBounds();
  const { near, far } = lightReach();
  const y = WINDOW_LIGHT.off;
  const geometry = new BufferGeometry();
  const positions = [
    [far, y, halfWidth],
    [near, y, halfWidth],
    [near, y, -halfWidth],
    [far, y, -halfWidth],
  ];
  geometry.setAttribute("position", new Float32BufferAttribute(positions.flat(), 3));
  geometry.setAttribute("uv", new Float32BufferAttribute([1, 1, 1, 0, 0, 0, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

/** Plaque below the window in the style of Room I's plaques; it repeats the HTML caption. */
export function windowPlaque(total: number, palette: Palette): Group {
  const { width, height, off, shade } = WINDOW_PLAQUE;
  const lines = [`${total.toLocaleString("en-US")} contributions`, "One pane for each day"];
  const texture = plaqueTexture("My last year on GitHub", lines, lines.length, width / height);
  const plaque = letteredBoard(0, 0, width, height, texture, palette, shade);
  plaque.position.set(END_WALL_FACE_X - off, (APRON.foot + APRON.head - APRON.margin) / 2, 0);
  plaque.rotation.y = -Math.PI / 2;
  plaque.name = "window-plaque";
  return plaque;
}

/**
 * Contribution-year glass for the end window, and its colored light on the floor. Both are
 * static; the floor light is dropped on lower quality tiers.
 */
export class LeadedWindow {
  readonly objects: Object3D[];
  private readonly glassTexture = leadedGlassTexture();
  private readonly glass: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly light: Mesh<BufferGeometry, ShaderMaterial>;
  private isGlazed = false;

  constructor() {
    const { x, halfWidth, foot, head } = glassBounds();
    this.glass = new Mesh(
      new PlaneGeometry(halfWidth * 2, head - foot),
      new MeshBasicMaterial({ map: this.glassTexture, toneMapped: false })
    );
    this.glass.position.set(x, (foot + head) / 2, 0);
    this.glass.rotation.y = -Math.PI / 2;
    this.glass.name = "leaded-glass";

    this.light = new Mesh(
      buildFloorLightGeometry(),
      new ShaderMaterial({
        uniforms: { ...UniformsUtils.clone(UniformsLib.fog), map: { value: this.glassTexture } },
        vertexShader: LIGHT_VERTEX,
        fragmentShader: LIGHT_FRAGMENT,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        fog: true,
      })
    );
    // After the daylight wash and before the furniture's contact shadows
    this.light.renderOrder = -0.4;
    this.light.name = "window-light";

    // Added up front so that their programs compile with the scene; hidden until a year is set
    this.glass.visible = false;
    this.light.visible = false;
    this.objects = [this.glass, this.light];
  }

  setYear(year: ContributionYear): void {
    // Only once: the texture size is fixed on first upload, and another year may have more weeks
    if (this.isGlazed) return;
    const tints = panes(year).map((week) =>
      week.map((level) => (level === null ? UNGLAZED : PANE_COLORS[level]))
    );
    paintLeadedGlass(this.glassTexture, tints);
    this.isGlazed = true;
    this.glass.visible = true;
  }

  update(allowsCostlyEffects: boolean): void {
    this.light.visible = this.isGlazed && allowsCostlyEffects;
  }
}
