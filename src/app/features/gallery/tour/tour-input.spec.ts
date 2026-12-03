import { canPressScroll, isTourControlEvent } from "./tour-input";

function markup(html: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  return root;
}

function find(root: ParentNode, selector: string): Element {
  const element = root.querySelector(selector);
  if (!element) throw new Error(`Missing ${selector}`);
  return element;
}

function fire<T extends Event>(target: EventTarget, event: T): T {
  target.dispatchEvent(event);
  return event;
}

const key = (name: string): KeyboardEvent =>
  new KeyboardEvent("keydown", { key: name, bubbles: true });
const press = (pointerType: string): PointerEvent =>
  new PointerEvent("pointerdown", { pointerType, bubbles: true });
const wheel = (): WheelEvent => new WheelEvent("wheel", { bubbles: true });
const touchmove = (): Event => new Event("touchmove", { bubbles: true });

describe("isTourControlEvent", () => {
  const gallery = markup(`
    <header class="hud"><button>Menu</button></header>
    <app-behind-switch><button>Behind the wall</button></app-behind-switch>
    <app-behind-panel><p>Draw calls</p></app-behind-panel>
    <app-tour-control><button>Pause</button></app-tour-control>
    <article><p>Room I</p></article>
  `);
  const tour = find(gallery, "app-tour-control button");
  const panel = find(gallery, "app-behind-panel p");
  const header = find(gallery, ".hud button");
  const toggle = find(gallery, "app-behind-switch button");
  const label = find(gallery, "article p");

  it("returns true for a modifier key pressed on its own anywhere", () => {
    for (const name of ["Shift", "Control", "Alt", "Meta"]) {
      expect(isTourControlEvent(key(name)))
        .withContext(name)
        .toBeTrue();
      expect(isTourControlEvent(fire(label, key(name))))
        .withContext(name)
        .toBeTrue();
    }
  });

  describe("wheel", () => {
    it("returns true inside the panel", () => {
      expect(isTourControlEvent(fire(panel, wheel()))).toBeTrue();
    });

    it("returns false outside the panel, even on the tour control and the header", () => {
      for (const [name, target] of Object.entries({ tour, header, toggle, label })) {
        expect(isTourControlEvent(fire(target, wheel())))
          .withContext(name)
          .toBeFalse();
      }
    });
  });

  describe("touchmove", () => {
    it("returns true on the tour control and in the panel", () => {
      for (const [name, target] of Object.entries({ tour, panel })) {
        expect(isTourControlEvent(fire(target, touchmove())))
          .withContext(name)
          .toBeTrue();
      }
    });

    it("returns false on the header, the switch and a label", () => {
      for (const [name, target] of Object.entries({ header, toggle, label })) {
        expect(isTourControlEvent(fire(target, touchmove())))
          .withContext(name)
          .toBeFalse();
      }
    });
  });

  describe("pointer and key events", () => {
    it("returns true for a pointer press on the tour control or a tour-safe control", () => {
      for (const [name, target] of Object.entries({ tour, panel, header, toggle })) {
        expect(isTourControlEvent(fire(target, press("mouse"))))
          .withContext(name)
          .toBeTrue();
      }
    });

    it("returns true for Enter, Space and Tab on the tour control or a tour-safe control", () => {
      for (const name of ["Enter", " ", "Tab"]) {
        expect(isTourControlEvent(fire(tour, key(name))))
          .withContext(name)
          .toBeTrue();
        expect(isTourControlEvent(fire(toggle, key(name))))
          .withContext(name)
          .toBeTrue();
      }
    });

    it("returns false for other keys on the tour control or a tour-safe control", () => {
      for (const name of ["ArrowDown", "PageDown", "End", "j"]) {
        expect(isTourControlEvent(fire(tour, key(name))))
          .withContext(name)
          .toBeFalse();
        expect(isTourControlEvent(fire(header, key(name))))
          .withContext(name)
          .toBeFalse();
      }
    });

    it("returns false for presses and control keys outside any control", () => {
      expect(isTourControlEvent(fire(label, press("mouse")))).toBeFalse();
      expect(isTourControlEvent(fire(label, key("Enter")))).toBeFalse();
    });
  });

  it("returns false for events whose target is not an element", () => {
    const text = document.createTextNode("Room I");

    expect(isTourControlEvent(fire(text, key("Enter")))).toBeFalse();
    expect(isTourControlEvent(fire(text, wheel()))).toBeFalse();
    expect(isTourControlEvent(fire(new EventTarget(), touchmove()))).toBeFalse();
    expect(isTourControlEvent(press("mouse"))).toBeFalse();
  });
});

describe("canPressScroll", () => {
  const page = markup(`
    <a href="#works"><span>Room II</span></a>
    <button type="button"><span>Next</span></button>
    <p>Room I</p>
  `);

  it("returns false for a mouse press on or inside a link", () => {
    expect(canPressScroll(fire(find(page, "a"), press("mouse")))).toBeFalse();
    expect(canPressScroll(fire(find(page, "a span"), press("mouse")))).toBeFalse();
  });

  it("returns false for a mouse press on or inside a button", () => {
    expect(canPressScroll(fire(find(page, "button"), press("mouse")))).toBeFalse();
    expect(canPressScroll(fire(find(page, "button span"), press("mouse")))).toBeFalse();
  });

  it("returns true for a mouse press elsewhere", () => {
    expect(canPressScroll(fire(find(page, "p"), press("mouse")))).toBeTrue();
    expect(canPressScroll(fire(new EventTarget(), press("mouse")))).toBeTrue();
  });

  it("returns false for touch and pen presses", () => {
    for (const pointerType of ["touch", "pen"]) {
      expect(canPressScroll(fire(find(page, "p"), press(pointerType))))
        .withContext(pointerType)
        .toBeFalse();
    }
  });
});
