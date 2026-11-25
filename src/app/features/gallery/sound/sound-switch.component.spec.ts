import { signal, WritableSignal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { GallerySound } from "./gallery-sound";
import { SoundSwitchComponent } from "./sound-switch.component";

describe("SoundSwitchComponent", () => {
  let fixture: ComponentFixture<SoundSwitchComponent>;
  let sound: { offered: boolean; on: WritableSignal<boolean>; toggle: jasmine.Spy };

  function mount(offered = true): HTMLButtonElement | null {
    sound = { offered, on: signal(false), toggle: jasmine.createSpy("toggle").and.callFake(() => sound.on.update((on) => !on)) };
    TestBed.configureTestingModule({ providers: [{ provide: GallerySound, useValue: sound }] });
    fixture = TestBed.createComponent(SoundSwitchComponent);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector("button");
  }

  afterEach(() => fixture.nativeElement.remove());

  it("is a button named Sound that says it is not pressed", () => {
    const button = mount()!;

    expect(button.type).toBe("button");
    expect(button.getAttribute("aria-label")).toBe("Sound");
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("switches the sound with a click and says so in its state and its icon", () => {
    const button = mount()!;
    const crossed = button.querySelector("svg")!.innerHTML;

    button.click();
    fixture.detectChanges();

    expect(sound.toggle).toHaveBeenCalledTimes(1);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.classList).toContain("on");
    expect(button.querySelector("svg")!.innerHTML).not.toBe(crossed);
  });

  it("draws its icon, hidden from assistive technology, and is large enough to press", () => {
    const button = mount()!;
    const box = button.getBoundingClientRect();

    expect(button.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
    expect(button.textContent!.trim()).toBe("Sound");
    expect(box.width).toBeGreaterThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(24);
  });

  it("renders nothing where the browser has no audio", () => {
    expect(mount(false)).toBeNull();
    expect(fixture.nativeElement.classList).toContain("hidden");
  });
});
