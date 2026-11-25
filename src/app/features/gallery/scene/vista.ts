import { MathUtils } from "three";
import { FIRST_WORK_STOP } from "./film";

/** The last stop, after the visitors' book and the letter: the look back along the axis to the statue. */
export function exitStop(works: number): number {
  return FIRST_WORK_STOP + works + 2;
}

/** How far the closing view has opened, 0 to 1, over the last stride of a route that ends at stop `exit`. */
export function vistaLevel(progress: number, exit: number): number {
  return MathUtils.smoothstep(progress, exit - 1, exit);
}

/** Every light in the hall has gone out by this many stops from it. */
const HALL_REACH = 2;

/**
 * The visitor's place on the route as the hall's own lights take it: looked back at from the exit, the hall is lit
 * as it is from the entrance. Up to the stop before the exit it is `progress` itself, or as far off as makes no difference.
 */
export function hallProgress(progress: number, exit: number): number {
  return Math.min(progress, Math.max(exit - progress, 0) * HALL_REACH);
}
