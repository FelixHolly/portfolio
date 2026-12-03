import { ViewEnvironment } from "./view-environment";

/** Test double for ViewEnvironment; defaults to a desktop with WebGL and nothing stored. */
export class FakeViewEnvironment
  implements
    Pick<
      ViewEnvironment,
      | "hasWebGL"
      | "prefersReducedMotion"
      | "hasFinePointer"
      | "prefersReducedData"
      | "viewport"
      | "storedChoice"
      | "storeChoice"
    >
{
  webgl = true;
  reducedMotion = false;
  finePointer = true;
  dataSaver = false;
  size = { width: 1440, height: 900 };
  stored: string | null = null;

  hasWebGL(): boolean {
    return this.webgl;
  }
  prefersReducedMotion(): boolean {
    return this.reducedMotion;
  }
  hasFinePointer(): boolean {
    return this.finePointer;
  }
  prefersReducedData(): boolean {
    return this.dataSaver;
  }
  viewport(): { width: number; height: number } {
    return this.size;
  }
  storedChoice(): string | null {
    return this.stored;
  }
  storeChoice(mode: string): void {
    this.stored = mode;
  }
}
