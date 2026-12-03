import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { NgOptimizedImage } from "@angular/common";
import { environment } from "../../../../../environments/environment";
import { ViewEnvironment } from "../../../../core/view-mode/view-environment";
import { HERO_SCENE_FACTORY } from "./hero-scene.factory";
import { HeroView, scrollProgress } from "./scene/hero-view";

type ImageState = "loading" | "ready" | "failed";

/** Longest wait for the browser to become idle before the scene loads anyway. */
const IDLE_TIMEOUT_MS = 2500;
/** Delay before the scene loads in browsers without requestIdleCallback. */
const IDLE_FALLBACK_MS = 600;

/** Calls `callback` once the browser is idle, unless `signal` aborts first. */
function whenIdle(window: Window, callback: () => void, signal: AbortSignal): void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS });
    signal.addEventListener("abort", () => window.cancelIdleCallback(id));
  } else {
    const id = window.setTimeout(callback, IDLE_FALLBACK_MS);
    signal.addEventListener("abort", () => window.clearTimeout(id));
  }
}

/**
 * Shows a still image of the statue. Where WebGL, a fine pointer, motion and data settings allow,
 * the live scene replaces it once the document has loaded, the browser is idle and it is on screen.
 */
@Component({
  selector: "app-entrance-statue",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage],
  templateUrl: "./statue.component.html",
  styleUrl: "./statue.component.scss",
})
export class StatueComponent {
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly viewEnvironment = inject(ViewEnvironment);
  private readonly createScene = inject(HERO_SCENE_FACTORY);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>("canvas");

  readonly imageState = signal<ImageState>("loading");
  /**
   * Whether the live scene is used; it turns false for good if the scene fails. Touch devices keep
   * the image because iOS never reports Save-Data.
   */
  readonly isAnimated = signal(
    this.viewEnvironment.hasWebGL() &&
      this.viewEnvironment.hasFinePointer() &&
      !this.viewEnvironment.prefersReducedMotion() &&
      !this.viewEnvironment.prefersReducedData()
  );
  /** True from the scene's first frame that shows the statue, when the canvas covers the image. */
  readonly isSceneShown = signal(false);

  /** Aborts the scene's listeners, observers and pending idle callback. */
  private readonly listeners = new AbortController();
  private scene?: HeroView;
  private isOnScreen = false;
  private isBrowserIdle = false;
  private isSceneRequested = false;
  /** Scroll offset at which the host has scrolled out of the viewport. */
  private exitScrollY = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => this.start(destroyRef));
  }

  private start(destroyRef: DestroyRef): void {
    const window = this.document.defaultView;
    const canvas = this.canvas()?.nativeElement;
    if (!window || !canvas) return;

    this.observeHost(window, canvas);

    // Nothing is fetched before the document has loaded and the browser is idle
    const signal = this.listeners.signal;
    const onIdle = () => {
      this.isBrowserIdle = true;
      this.loadScene(window, canvas);
    };
    if (this.document.readyState === "complete") {
      whenIdle(window, onIdle, signal);
    } else {
      window.addEventListener("load", () => whenIdle(window, onIdle, signal), {
        once: true,
        signal,
      });
    }
    destroyRef.onDestroy(() => this.closeScene());
  }

  private observeHost(window: Window, canvas: HTMLCanvasElement): void {
    const host = this.host.nativeElement;

    // Off screen, the scene is neither loaded nor rendered
    const intersection = new IntersectionObserver((entries) => {
      this.isOnScreen = entries[entries.length - 1].isIntersecting;
      this.loadScene(window, canvas);
      this.updatePaused();
    });
    intersection.observe(host);

    const resize = new ResizeObserver(() => {
      this.fitScene(window, canvas);
      this.updateScroll(window);
    });
    resize.observe(canvas);
    resize.observe(host);

    this.listeners.signal.addEventListener("abort", () => {
      intersection.disconnect();
      resize.disconnect();
    });
  }

  private loadScene(window: Window, canvas: HTMLCanvasElement): void {
    if (this.isSceneRequested || !this.isOnScreen || !this.isBrowserIdle) return;
    this.isSceneRequested = true;

    const { dracoPath, models } = environment.assets;
    this.createScene(canvas, {
      assets: { dracoPath, lionModel: models.heroModel },
      onReady: () => this.isSceneShown.set(true),
      onLost: () => this.abandonScene(),
    })
      .then((scene) => this.attachScene(window, canvas, scene))
      .catch(() => this.abandonScene());
  }

  private attachScene(window: Window, canvas: HTMLCanvasElement, scene: HeroView): void {
    const signal = this.listeners.signal;
    if (signal.aborted) {
      scene.dispose();
      return;
    }
    this.scene = scene;
    window.addEventListener("scroll", () => this.updateScroll(window), { passive: true, signal });
    window.addEventListener("pointermove", (event) => this.updatePointer(window, event), {
      passive: true,
      signal,
    });
    this.document.addEventListener("visibilitychange", () => this.updatePaused(), { signal });
    this.fitScene(window, canvas);
    this.updateScroll(window);
    this.updatePaused();
  }

  /** Measures the scroll range and keeps the dust below the host's top, clear of the heading. */
  private fitScene(window: Window, canvas: HTMLCanvasElement): void {
    const canvasBox = canvas.getBoundingClientRect();
    const hostBox = this.host.nativeElement.getBoundingClientRect();
    this.exitScrollY = hostBox.bottom + window.scrollY;
    const ceiling = canvasBox.height > 0 ? (hostBox.top - canvasBox.top) / canvasBox.height : 0;
    this.scene?.resize(ceiling);
  }

  private updateScroll(window: Window): void {
    this.scene?.setScroll(scrollProgress(window.scrollY, this.exitScrollY));
  }

  private updatePointer(window: Window, event: PointerEvent): void {
    // Touch and pen moves usually scroll the page and must not move the camera
    if (event.pointerType !== "mouse") return;
    const x = (event.clientX / window.innerWidth) * 2 - 1;
    const y = (event.clientY / window.innerHeight) * 2 - 1;
    this.scene?.setPointer(x, y);
  }

  private updatePaused(): void {
    this.scene?.setPaused(!this.isOnScreen || this.document.hidden);
  }

  private closeScene(): void {
    this.listeners.abort();
    this.scene?.dispose();
    this.scene = undefined;
  }

  /** Falls back to the still image for good. */
  private abandonScene(): void {
    this.closeScene();
    this.isSceneShown.set(false);
    this.isAnimated.set(false);
  }
}
