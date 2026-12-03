import { httpResource } from "@angular/common/http";
import { computed, effect, Injectable } from "@angular/core";
import { ContributionYear, readContributionYear } from "./contribution-year";

const SNAPSHOT_URL = "assets/data/contributions.json";

/** Loads the GitHub contribution snapshot shown in the leaded window of Room IV. */
@Injectable({ providedIn: "root" })
export class ContributionsService {
  private readonly snapshot = httpResource(() => SNAPSHOT_URL, { parse: readContributionYear });

  /** Null until the snapshot has loaded, and permanently if it is missing or invalid. */
  readonly year = computed(() => (this.snapshot.hasValue() ? this.snapshot.value() : null) ?? null);

  /** The year for the scene, which reads it once. Resolves when loading succeeds or fails. */
  readonly settled = new Promise<ContributionYear | null>((resolve) => {
    const watcher = effect(() => {
      const status = this.snapshot.status();
      if (status !== "resolved" && status !== "error") return;
      resolve(this.year());
      watcher.destroy();
    });
  });
}
