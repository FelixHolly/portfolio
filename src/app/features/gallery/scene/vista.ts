import { MathUtils } from "three";
import { FIRST_WORK_STOP } from "./layout";

/** Index of the last stop, after the visitors' book and the desk: the view back along the axis. */
export function exitStop(workCount: number): number {
  return FIRST_WORK_STOP + workCount + 2;
}

/** Blend towards the closing view, 0 to 1, over the segment that ends at stop `exit`. */
export function vistaLevel(progress: number, exit: number): number {
  return MathUtils.smoothstep(progress, exit - 1, exit);
}

/** Distance from the hall, in stops, beyond which none of its lights change. */
const HALL_REACH = 2;

/**
 * Progress value used to light the entrance hall. Near the exit it mirrors back towards 0, so the
 * hall is lit as seen from the entrance; up to the stop before the exit it has no visible effect.
 */
export function hallProgress(progress: number, exit: number): number {
  return Math.min(progress, Math.max(exit - progress, 0) * HALL_REACH);
}
