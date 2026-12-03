import {
  CAMERA_LIFT,
  CAMERA_ORBIT,
  cameraLiftFor,
  lightLevelFor,
  orbitAngleFor,
  scrollProgress,
} from "./hero-view";

describe("scrollProgress", () => {
  it("returns 0 at the top and 1 once the entrance has scrolled out", () => {
    expect(scrollProgress(0, 800)).toBe(0);
    expect(scrollProgress(200, 800)).toBe(0.25);
    expect(scrollProgress(800, 800)).toBe(1);
  });

  it("clamps to 1 past the exit and to 0 for overscroll above the top", () => {
    expect(scrollProgress(5000, 800)).toBe(1);
    expect(scrollProgress(-40, 800)).toBe(0);
  });

  it("returns 0 while the exit offset is 0", () => {
    expect(scrollProgress(300, 0)).toBe(0);
  });
});

describe("orbitAngleFor", () => {
  it("returns 0 with the pointer centred and the page at the top", () => {
    expect(orbitAngleFor(0, 0)).toBe(0);
  });

  it("turns a few degrees towards the pointer in either direction", () => {
    expect(CAMERA_ORBIT.pointer).toBeLessThan(0.14);
    expect(orbitAngleFor(1, 0)).toBeCloseTo(CAMERA_ORBIT.pointer, 6);
    expect(orbitAngleFor(-1, 0)).toBeCloseTo(-CAMERA_ORBIT.pointer, 6);
    expect(orbitAngleFor(0.5, 0)).toBeCloseTo(CAMERA_ORBIT.pointer / 2, 6);
  });

  it("turns linearly with scroll progress", () => {
    expect(orbitAngleFor(0, 0.5)).toBeCloseTo(CAMERA_ORBIT.scroll / 2, 6);
    expect(orbitAngleFor(0, 1)).toBeCloseTo(CAMERA_ORBIT.scroll, 6);
  });

  it("adds both contributions and clamps each to its range", () => {
    expect(orbitAngleFor(1, 1)).toBeCloseTo(CAMERA_ORBIT.pointer + CAMERA_ORBIT.scroll, 6);
    expect(orbitAngleFor(3, 4)).toBeCloseTo(CAMERA_ORBIT.pointer + CAMERA_ORBIT.scroll, 6);
    expect(orbitAngleFor(-3, -1)).toBeCloseTo(-CAMERA_ORBIT.pointer, 6);
  });
});

describe("cameraLiftFor", () => {
  it("lowers the camera as the pointer moves up, and the reverse, by at most 0.3 m", () => {
    expect(CAMERA_LIFT).toBeLessThan(0.3);
    expect(cameraLiftFor(0)).toBe(0);
    expect(cameraLiftFor(-1)).toBeCloseTo(-CAMERA_LIFT, 6);
    expect(cameraLiftFor(1)).toBeCloseTo(CAMERA_LIFT, 6);
    expect(cameraLiftFor(9)).toBeCloseTo(CAMERA_LIFT, 6);
  });
});

describe("lightLevelFor", () => {
  it("stays at 1 near the top of the page", () => {
    expect(lightLevelFor(0)).toBe(1);
    expect(lightLevelFor(0.1)).toBe(1);
  });

  it("decreases monotonically as the user scrolls", () => {
    const levels = [0.2, 0.35, 0.5, 0.65, 0.8].map(lightLevelFor);

    expect(levels).toEqual([...levels].sort((a, b) => b - a));
    expect(levels[0]).toBeLessThan(1);
    expect(lightLevelFor(0.485)).toBeCloseTo(0.55, 2);
  });

  it("bottoms out at 0.1 instead of 0", () => {
    expect(lightLevelFor(0.85)).toBeCloseTo(0.1, 6);
    expect(lightLevelFor(1)).toBeCloseTo(0.1, 6);
    expect(lightLevelFor(7)).toBeCloseTo(0.1, 6);
  });
});
