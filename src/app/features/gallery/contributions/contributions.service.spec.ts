import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { ApplicationRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ContributionYear } from "./contribution-year";
import { ContributionsService } from "./contributions.service";

const YEAR: ContributionYear = { from: "2026-01-04", to: "2026-01-10", total: 6, weeks: [[0, 1, 0, 3, 0, 2, 0]] };

describe("ContributionsService", () => {
  let service: ContributionsService;
  let http: HttpTestingController;

  /** Lets the request go out, answers it with `answer`, and waits for the service to have read the answer. */
  async function answered(answer: (request: ReturnType<HttpTestingController["expectOne"]>) => void): Promise<ContributionYear | null> {
    TestBed.tick();
    answer(http.expectOne("assets/data/contributions.json"));
    await TestBed.inject(ApplicationRef).whenStable();
    TestBed.tick();
    return service.settled;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ContributionsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("knows no year before the snapshot has loaded", () => {
    TestBed.tick();

    expect(service.year()).toBeNull();
    http.expectOne("assets/data/contributions.json").flush(YEAR);
  });

  it("gives the year to the page and to the scene once the snapshot has loaded", async () => {
    const settled = await answered((request) => request.flush(YEAR));

    expect(settled).toEqual(YEAR);
    expect(service.year()).toEqual(YEAR);
  });

  it("asks for the snapshot once, with a plain GET", () => {
    TestBed.tick();
    const request = http.expectOne("assets/data/contributions.json");

    expect(request.request.method).toBe("GET");
    request.flush(YEAR);
  });

  it("has no year when the snapshot is malformed", async () => {
    const settled = await answered((request) => request.flush({ ...YEAR, total: 7 }));

    expect(settled).toBeNull();
    expect(service.year()).toBeNull();
  });

  it("has no year when the snapshot is missing", async () => {
    const settled = await answered((request) => request.flush("Not found", { status: 404, statusText: "Not Found" }));

    expect(settled).toBeNull();
    expect(service.year()).toBeNull();
  });

  it("has no year when the network fails", async () => {
    const settled = await answered((request) => request.error(new ProgressEvent("error")));

    expect(settled).toBeNull();
    expect(service.year()).toBeNull();
  });
});
