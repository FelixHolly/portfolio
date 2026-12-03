import { signal, WritableSignal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { GallerySound } from "./gallery-sound";
import { SoundSwitchComponent } from "./sound-switch.component";

describe("SoundSwitchComponent", () => {
  let fixture: ComponentFixture<SoundSwitchComponent>;
  let sound: { isSupported: boolean; isOn: WritableSignal<boolean>; toggle: jasmine.Spy };

  function mount(isSupported = true): HTMLButtonElement | null {
    sound = {
      isSupported,
      isOn: signal(false),
      toggle: jasmine.createSpy("toggle").and.callFake(() => sound.isOn.update((on) => !on)),
    };
    TestBed.configureTestingModule({ providers: [{ provide: GallerySound, useValue: sound }] });
    fixture = TestBed.createComponent(SoundSwitchComponent);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector("button");
  }

  afterEach(() => fixture.nativeElement.remove());

  it("renders a button named Sound that is not pressed", () => {
    const button = mount()!;

    expect(button.type).toBe("button");
    expect(button.getAttribute("aria-label")).toBe("Sound");
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("toggles the sound on click and updates its pressed state and icon", () => {
    const button = mount()!;
    const mutedIcon = button.querySelector("svg")!.innerHTML;

    button.click();
    fixture.detectChanges();

    expect(sound.toggle).toHaveBeenCalledTimes(1);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.classList).toContain("on");
    expect(button.querySelector("svg")!.innerHTML).not.toBe(mutedIcon);
  });

  it("has an aria-hidden icon and a target of at least 24 by 24 pixels", () => {
    const button = mount()!;
    const box = button.getBoundingClientRect();

    expect(button.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
    expect(button.textContent!.trim()).toBe("Sound");
    expect(box.width).toBeGreaterThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(24);
  });

  it("renders nothing without the Web Audio API", () => {
    expect(mount(false)).toBeNull();
    expect(fixture.nativeElement.classList).toContain("hidden");
  });
});
