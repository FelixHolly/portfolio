import { MeshStandardMaterial, WebGLProgramParametersWithUniforms } from "three";

/** Peak sheen intensity, as a fraction of the base color. */
export const SHEEN = 0.42;

const FRAGMENT_PARS = /* glsl */ `
  uniform float giltSheen;
`;

// The scene has no environment map, so this fakes the reflection of a soft band of light slightly
// towards +x, the direction of the route. The highlight slides along frames as the camera passes.
const SHEEN_FRAGMENT = /* glsl */ `
  if (giltSheen > 0.0) {
    vec3 reflected = inverseTransformDirection(
      reflect(-normalize(vViewPosition), normal),
      viewMatrix
    );
    float offset = reflected.x - 0.22;
    float band = exp(-offset * offset / 0.02)
      * smoothstep(-0.5, 0.0, reflected.y)
      * (1.0 - smoothstep(0.3, 0.8, reflected.y));
    float luma = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
    float lit = mix(0.3, 1.0, clamp(luma * 6.0, 0.0, 1.0));
    outgoingLight += diffuseColor.rgb * giltSheen * band * lit;
  }
`;

/** Gold material with a view-dependent sheen that moves across the surface as the camera moves. */
export class Gilt extends MeshStandardMaterial {
  private readonly sheen = { value: SHEEN };

  constructor() {
    super({ color: 0xc7a44a, roughness: 0.38, metalness: 0.65 });
  }

  /** Enables the sheen; turned off on lower quality tiers. */
  set sheenEnabled(enabled: boolean) {
    this.sheen.value = enabled ? SHEEN : 0;
  }

  get sheenEnabled(): boolean {
    return this.sheen.value > 0;
  }

  override onBeforeCompile(shader: WebGLProgramParametersWithUniforms): void {
    shader.uniforms["giltSheen"] = this.sheen;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <opaque_fragment>", `${SHEEN_FRAGMENT}\n#include <opaque_fragment>`);
  }

  override customProgramCacheKey(): string {
    return "gilt";
  }
}
