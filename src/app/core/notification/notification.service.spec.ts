import { TestBed } from "@angular/core/testing";
import { NotificationService } from "./notification.service";

describe("NotificationService", () => {
  let service: NotificationService;

  beforeEach(() => {
    jasmine.clock().install();
    service = TestBed.inject(NotificationService);
  });

  afterEach(() => jasmine.clock().uninstall());

  it("starts with no notification", () => {
    expect(service.notification()).toBeNull();
  });

  it("defaults to the info type", () => {
    service.showNotification("FYI", "Something happened.");

    expect(service.notification()).toEqual({
      title: "FYI",
      message: "Something happened.",
      type: "info",
    });
  });

  it("sets the type for each show method", () => {
    service.showSuccess("a", "b");
    expect(service.notification()?.type).toBe("success");
    service.showWarning("a", "b");
    expect(service.notification()?.type).toBe("warning");
    service.showInfo("a", "b");
    expect(service.notification()?.type).toBe("info");
    service.showError("a", "b");
    expect(service.notification()?.type).toBe("error");
  });

  it("clears a notification after 5 s and an error after 7 s", () => {
    service.showInfo("FYI", "Something happened.");
    jasmine.clock().tick(4999);
    expect(service.notification()).not.toBeNull();
    jasmine.clock().tick(1);
    expect(service.notification()).toBeNull();

    service.showError("Broken", "Reload.");
    jasmine.clock().tick(6999);
    expect(service.notification()).not.toBeNull();
    jasmine.clock().tick(1);
    expect(service.notification()).toBeNull();
  });

  it("restarts the timer when a notification replaces another", () => {
    service.showInfo("First", "One.");
    jasmine.clock().tick(4000);
    service.showInfo("Second", "Two.");

    jasmine.clock().tick(1500);
    expect(service.notification()?.title)
      .withContext("after the first notification's timeout")
      .toBe("Second");
    jasmine.clock().tick(3500);
    expect(service.notification()).toBeNull();
  });

  it("cancels the timer of a dismissed notification", () => {
    service.showInfo("First", "One.");
    service.clearNotification();
    jasmine.clock().tick(4000);
    service.showError("Second", "Two.");

    jasmine.clock().tick(1500);
    expect(service.notification()?.title).toBe("Second");
  });

  it("clears safely when nothing is shown", () => {
    expect(() => service.clearNotification()).not.toThrow();
    expect(service.notification()).toBeNull();
  });
});
