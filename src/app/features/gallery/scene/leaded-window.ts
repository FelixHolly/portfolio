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
import { GLASS, panes, UNGLAZED } from "./glazing";
import { DOOR, END_WALL_X, END_WINDOW, WALL_THICKNESS } from "./layout";
import { APRON } from "./rooms";
import { leadedGlassTexture, paintLeadedGlass, plaqueTexture } from "./textures";

/** The face of the wall the window is set in. */
const WALL = END_WALL_X - WALL_THICKNESS / 2;
/** How far the leaded glass stands in front of the back of the window's recess, clear of the plain panes it covers. */
const PROUD = 0.014;
/**
 * The glass's light on the floor: how high above the horizon the daylight comes in (radians), how far it stands off
 * the floor, its strength at the foot of the window, and the share of that left where the top of the window falls.
 */
export const WINDOW_LIGHT = { sun: 0.58, off: 0.006, strength: 0.27, far: 0.55 } as const;
/** How much softer than the glass its light lies on the floor, in halvings of the picture, at its near end and its far end. */
const SOFT = { near: 4.2, far: 5.2 } as const;
/** The plaque on the apron under the sill, how far its middle stands off the wall, and the brightness it keeps in the window's shade: the room's title is set over it. */
export const WINDOW_PLAQUE = { width: 0.9, height: 0.38, off: 0.022, shade: 0.45 } as const;

/** The leaded glass inside the window's dark frame: where it stands along the building, half its width, and its foot and head. */
export function glassPlace(): { x: number; halfWidth: number; foot: number; head: number } {
  const { width, sill, recess, bar } = END_WINDOW;
  return { x: WALL + recess - PROUD, halfWidth: width / 2 - bar, foot: sill + bar, head: DOOR.height - bar };
}

/** How far along the building the light through the glass meets the floor: the window's foot falls at `near`, its head at `far`. */
export function lightReach(): { near: number; far: number } {
  const { x, foot, head } = glassPlace();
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

const glsl = (value: number) => value.toFixed(3);

// The glass's own picture, softer and fainter the further its light has travelled, with no edge of its own.
// It thins out with the fog, as the painted light from above does.
const LIGHT_FRAGMENT = /* glsl */ `
  #include <fog_pars_fragment>
  uniform sampler2D map;
  varying vec2 vUv;
  void main() {
    vec3 glass = texture2D(map, vUv, mix(${glsl(SOFT.near)}, ${glsl(SOFT.far)}, vUv.y)).rgb;
    float sides = smoothstep(0.0, 0.1, vUv.x) * smoothstep(0.0, 0.1, 1.0 - vUv.x);
    float ends = smoothstep(0.0, 0.08, vUv.y) * smoothstep(0.0, 0.16, 1.0 - vUv.y);
    float light = ${glsl(WINDOW_LIGHT.strength)} * mix(1.0, ${glsl(WINDOW_LIGHT.far)}, vUv.y) * sides * ends;
    #ifdef USE_FOG
      light *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor = vec4(glass, light);
    #include <colorspace_fragment>
  }
`;

/** The patch of floor the glass lights, carrying the glass's picture: the window's foot at its near end, its head at its far end. */
function lightGeometry(): BufferGeometry {
  const { halfWidth } = glassPlace();
  const { near, far } = lightReach();
  const y = WINDOW_LIGHT.off;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([far, y, halfWidth, near, y, halfWidth, near, y, -halfWidth, far, y, -halfWidth], 3));
  geometry.setAttribute("uv", new Float32BufferAttribute([1, 1, 1, 0, 0, 0, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

/** The window's plaque, lettered like the plaques of Room I: it says in the scene what the page says in text. */
export function windowPlaque(total: number, palette: Palette): Group {
  const { width, height, off, shade } = WINDOW_PLAQUE;
  const lines = [`${total.toLocaleString("en-US")} contributions`, "One pane for each day"];
  const plaque = letteredBoard(0, 0, width, height, plaqueTexture("My last year on GitHub", lines, lines.length, width / height), palette, shade);
  plaque.position.set(WALL - off, (APRON.foot + APRON.head - APRON.margin) / 2, 0);
  plaque.rotation.y = -Math.PI / 2;
  plaque.name = "window-plaque";
  return plaque;
}

// The last room's window once the year is known: leaded glass over its plain panes, and the glass's colours
// lying on the floor before it. Both are still; the light on the floor is the costly part and goes with the quality.
export class LeadedWindow {
  readonly objects: Object3D[];
  private readonly picture = leadedGlassTexture();
  private readonly glass: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly light: Mesh<BufferGeometry, ShaderMaterial>;
  private glazed = false;

  constructor() {
    const { x, halfWidth, foot, head } = glassPlace();
    this.glass = new Mesh(new PlaneGeometry(halfWidth * 2, head - foot), new MeshBasicMaterial({ map: this.picture, toneMapped: false }));
    this.glass.position.set(x, (foot + head) / 2, 0);
    this.glass.rotation.y = -Math.PI / 2;
    this.glass.name = "leaded-glass";

    this.light = new Mesh(
      lightGeometry(),
      new ShaderMaterial({
        uniforms: { ...UniformsUtils.clone(UniformsLib.fog), map: { value: this.picture } },
        vertexShader: LIGHT_VERTEX,
        fragmentShader: LIGHT_FRAGMENT,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        fog: true,
      }),
    );
    // Over the painted light from above, under the furniture's own shadows
    this.light.renderOrder = -0.4;
    this.light.name = "window-light";

    // In the scene from the start, so their shaders are made with everyone else's, and unseen until there is a year to show
    this.glass.visible = false;
    this.light.visible = false;
    this.objects = [this.glass, this.light];
  }

  glaze(year: ContributionYear): void {
    // Once only: the picture's size is fixed with its first upload, and a second year could be of another length
    if (this.glazed) return;
    paintLeadedGlass(
      this.picture,
      panes(year).map((week) => week.map((level) => (level === null ? UNGLAZED : GLASS[level]))),
    );
    this.glazed = true;
    this.glass.visible = true;
  }

  /** `costly` is false once quality has stepped down. */
  update(costly: boolean): void {
    this.light.visible = this.glazed && costly;
  }
}
