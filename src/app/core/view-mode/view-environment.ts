import { inject, Injectable, DOCUMENT } from "@angular/core";

const STORAGE_KEY = "fh.view";

/** Network Information API (`navigator.connection`), which lib.dom does not type. */
interface NavigatorConnection {
  connection?: { saveData?: boolean };
}

/** Browser capabilities and storage that the view mode choice depends on; replaced in specs. */
@Injectable({ providedIn: "root" })
export class ViewEnvironment {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView;

  /** Checks only that the WebGL API exists; creating a context would delay the first paint. */
  hasWebGL(): boolean {
    return typeof this.window?.WebGLRenderingContext === "function";
  }

  prefersReducedMotion(): boolean {
    return this.matches("(prefers-reduced-motion: reduce)");
  }

  hasFinePointer(): boolean {
    return this.matches("(pointer: fine)");
  }

  prefersReducedData(): boolean {
    const navigator = this.window?.navigator as (Navigator & NavigatorConnection) | undefined;
    return navigator?.connection?.saveData === true;
  }

  viewport(): { width: number; height: number } {
    return { width: this.window?.innerWidth ?? 0, height: this.window?.innerHeight ?? 0 };
  }

  storedChoice(): string | null {
    try {
      return this.window?.localStorage.getItem(STORAGE_KEY) ?? null;
    } catch {
      return null;
    }
  }

  storeChoice(mode: string): void {
    try {
      this.window?.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Storage can throw, e.g. in private browsing; the choice then lasts for the session only.
    }
  }

  private matches(query: string): boolean {
    return this.window?.matchMedia?.(query).matches ?? false;
  }
}
