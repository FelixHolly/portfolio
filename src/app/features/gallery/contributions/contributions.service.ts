import { httpResource } from "@angular/common/http";
import { computed, effect, Injectable } from "@angular/core";
import { ContributionYear, readContributionYear } from "./contribution-year";

const SNAPSHOT = "assets/data/contributions.json";

/** The owner's last year on GitHub, which the window of Room IV is glazed with. */
@Injectable({ providedIn: "root" })
export class ContributionsService {
  private readonly file = httpResource(() => SNAPSHOT, { parse: readContributionYear });

  /** Null until the snapshot has loaded, and for good when it is missing or malformed. */
  readonly year = computed(() => (this.file.hasValue() ? this.file.value() : null) ?? null);

  /** The same year for the scene, which takes it once: resolved when the snapshot has loaded or failed. */
  readonly settled = new Promise<ContributionYear | null>((resolve) => {
    const watching = effect(() => {
      const status = this.file.status();
      if (status !== "resolved" && status !== "error") return;
      resolve(this.year());
      watching.destroy();
    });
  });
}
