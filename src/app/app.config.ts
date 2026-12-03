import {
  ApplicationConfig,
  ErrorHandler,
  isDevMode,
  provideZonelessChangeDetection,
} from "@angular/core";
import { provideRouter, withInMemoryScrolling, withRouterConfig } from "@angular/router";
import { provideServiceWorker } from "@angular/service-worker";

import { routes } from "./app.routes";
import { GlobalErrorHandler } from "./core/error-handler/global-error-handler.service";

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideRouter(
      routes,
      // Emits Scroll events with the target anchor (links, legacy /#projects URLs). The catalogue
      // scrolls there with ScrollGlide, because Mobile Safari's native smooth scroll is too abrupt.
      withInMemoryScrolling({ anchorScrolling: "disabled" }),
      // Following a link to the current fragment must scroll to it again.
      withRouterConfig({ onSameUrlNavigation: "reload" })
    ),
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    provideServiceWorker("ngsw-worker.js", {
      enabled: !isDevMode(),
      // Registered late so the service worker does not compete with the initial render.
      registrationStrategy: "registerWhenStable:30000",
    }),
  ],
};
