import { Injectable, signal } from "@angular/core";

/** Current place id (see places.ts), shared by the gallery and catalogue views. */
@Injectable({ providedIn: "root" })
export class PlaceService {
  readonly current = signal("entrance");
}
