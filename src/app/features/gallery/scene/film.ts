import { SceneWork } from "./gallery-view";

/** Index of the first work's stop, after the entrance, portrait, skills and works overview. */
export const FIRST_WORK_STOP = 4;
/** Distance from its stop, in stops, within which a film keeps playing. */
export const FILM_REACH = 0.25;

export interface FilmPlacement {
  /** Index of the work in the works list, which is also the index of its slot. */
  work: number;
  stop: number;
  src: string;
}

/** Places the film of the first work that has one. Only one film exists, so one decoder runs. */
export function filmPlacement(
  works: readonly SceneWork[],
  allowed: boolean
): FilmPlacement | undefined {
  if (!allowed) return undefined;
  const work = works.findIndex((candidate) => !!candidate.film);
  const src = works[work]?.film;
  return src ? { work, stop: FIRST_WORK_STOP + work, src } : undefined;
}

export function filmShouldPlay(progress: number, stop: number, isHeld: boolean): boolean {
  return !isHeld && Math.abs(progress - stop) <= FILM_REACH;
}
