import { Color, ShaderMaterial, Texture, Vector2 } from "three";
import { EMPTY_PICTURE_COLOR } from "./exhibits";
import { coverFit } from "./textures";

/**
 * Colour grading that fits any photograph into the gallery palette.
 * Mirrors `.picture--toned` in the catalogue CSS; change both together.
 */
export const PORTRAIT_TONE = {
  /** 1 keeps the original colour, 0 is greyscale. */
  saturation: 0.6,
  /** Warm tint colour, and how strongly it is applied (0 to 1). */
  tint: 0xffdcae,
  warmth: 0.6,
  /** Overall brightness; matches the level of the works' pictures. */
  level: 0.73,
  /** Vignette strength, and its start as a distance from the centre (0 centre, 1 corner). */
  edge: 0.5,
  edgeFrom: 0.42,
} as const;

const VERTEX = /* glsl */ `
  uniform vec2 crop;
  uniform vec2 cropFrom;
  varying vec2 vUv;
  varying vec2 vMapUv;
  void main() {
    vUv = uv;
    vMapUv = uv * crop + cropFrom;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 tint;
  uniform vec3 unhung;
  uniform float hung;
  uniform float saturation;
  uniform float warmth;
  uniform float level;
  uniform float edge;
  uniform float edgeFrom;
  varying vec2 vUv;
  varying vec2 vMapUv;
  void main() {
    vec3 colour = texture2D(map, vMapUv).rgb;
    float grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
    colour = mix(vec3(grey), colour, saturation) * mix(vec3(1.0), tint, warmth);
    // 0.7071 is the distance from the centre to a corner in UV space
    float fromMiddle = length(vUv - 0.5) / 0.7071;
    colour *= level * (1.0 - edge * smoothstep(edgeFrom, 1.0, fromMiddle));
    gl_FragColor = vec4(mix(unhung, colour, hung), 1.0);
    #include <colorspace_fragment>
  }
`;

/** Portrait material: a dark placeholder until a texture is set, then the graded photograph. */
export function portraitMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      map: { value: null },
      crop: { value: new Vector2(1, 1) },
      cropFrom: { value: new Vector2(0, 0) },
      tint: { value: new Color(PORTRAIT_TONE.tint) },
      unhung: { value: new Color(EMPTY_PICTURE_COLOR) },
      hung: { value: 0 },
      saturation: { value: PORTRAIT_TONE.saturation },
      warmth: { value: PORTRAIT_TONE.warmth },
      level: { value: PORTRAIT_TONE.level },
      edge: { value: PORTRAIT_TONE.edge },
      edgeFrom: { value: PORTRAIT_TONE.edgeFrom },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
}

/** Sets the portrait texture, cropped to `frameAspect` and anchored at the top like the works. */
export function hangPortrait(
  material: ShaderMaterial,
  texture: Texture,
  frameAspect: number,
  imageAspect?: number
): void {
  coverFit(texture, frameAspect, imageAspect);
  material.uniforms["crop"].value.copy(texture.repeat);
  material.uniforms["cropFrom"].value.copy(texture.offset);
  material.uniforms["map"].value = texture;
  material.uniforms["hung"].value = 1;
}
