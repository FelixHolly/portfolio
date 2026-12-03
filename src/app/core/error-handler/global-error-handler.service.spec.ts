import { TestBed } from "@angular/core/testing";
import { NotificationService } from "../notification/notification.service";
import { GlobalErrorHandler } from "./global-error-handler.service";

describe("GlobalErrorHandler", () => {
  let handler: GlobalErrorHandler;
  let notifications: jasmine.SpyObj<NotificationService>;
  let logged: jasmine.Spy;

  const notifiedTitle = (error: unknown): string => {
    handler.handleError(error);
    return notifications.showError.calls.mostRecent().args[0];
  };

  beforeEach(() => {
    notifications = jasmine.createSpyObj<NotificationService>("NotificationService", ["showError"]);
    logged = spyOn(console, "error");
    TestBed.configureTestingModule({
      providers: [GlobalErrorHandler, { provide: NotificationService, useValue: notifications }],
    });
    handler = TestBed.inject(GlobalErrorHandler);
  });

  it("logs the error and shows one notification", () => {
    const error = new Error("boom");

    handler.handleError(error);

    expect(logged).toHaveBeenCalledOnceWith("Global error caught:", error);
    expect(notifications.showError).toHaveBeenCalledOnceWith(
      "Unexpected Error",
      "Something went wrong. Please try again or refresh the page."
    );
  });

  it("recognises chunk load failures in each browser's wording", () => {
    expect(
      notifiedTitle(
        new TypeError("Failed to fetch dynamically imported module: https://x/chunk-A.js")
      )
    ).toBe("Loading Error");
    expect(notifiedTitle(new TypeError("error loading dynamically imported module"))).toBe(
      "Loading Error"
    );
    expect(notifiedTitle(new TypeError("Importing a module script failed."))).toBe("Loading Error");
    expect(notifiedTitle(new Error("Loading chunk 12 failed"))).toBe("Loading Error");
  });

  it("recognises 3D and network errors", () => {
    expect(notifiedTitle(new Error("Error creating WebGL context"))).toBe("3D Graphics Error");
    expect(notifiedTitle(new Error("THREE.GLTFLoader: could not parse"))).toBe("3D Graphics Error");
    expect(notifiedTitle(new TypeError("Failed to fetch"))).toBe("Network Error");
    expect(notifiedTitle(new Error("Request timeout"))).toBe("Network Error");
  });

  it("matches the error name as well as the message", () => {
    const error = new Error("something");
    error.name = "NetworkError";

    expect(notifiedTitle(error)).toBe("Network Error");
  });

  it("handles strings, plain objects and non-object values", () => {
    expect(notifiedTitle("network down")).toBe("Network Error");
    expect(notifiedTitle({ message: "WebGL lost" })).toBe("3D Graphics Error");
    expect(notifiedTitle({ status: 412, text: "nope" })).toBe("Unexpected Error");
    expect(notifiedTitle(null)).toBe("Unexpected Error");
    expect(notifiedTitle(undefined)).toBe("Unexpected Error");
    expect(notifiedTitle(42)).toBe("Unexpected Error");
  });
});
