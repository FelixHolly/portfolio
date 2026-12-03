export const TOUR_CONTROL_SELECTOR = "app-tour-control";
/** Controls outside the labels that can be operated without ending a running tour. */
export const TOUR_SAFE_SELECTOR = ".hud, app-behind-switch, app-behind-panel";
/** The one tour-safe element that scrolls its own content. */
const SCROLLABLE_PANEL_SELECTOR = "app-behind-panel";
/** Keys that operate a focused control; any other key pressed on one navigates the gallery. */
const CONTROL_KEYS = ["Enter", " ", "Tab"];
const MODIFIER_KEYS = ["Shift", "Control", "Alt", "Meta"];

/**
 * Returns true for input that operates a control instead of moving the page. Such input
 * interrupts neither the tour nor the glide it is running.
 */
export function isTourControlEvent(event: Event): boolean {
  // A modifier on its own scrolls nothing; it may begin a shortcut such as switching tabs.
  if (event instanceof KeyboardEvent && MODIFIER_KEYS.includes(event.key)) return true;

  const target = event.target instanceof Element ? event.target : null;
  // The wheel scrolls the page from anywhere except inside the panel, which scrolls itself.
  if (event.type === "wheel") return target?.closest(SCROLLABLE_PANEL_SELECTOR) != null;
  // A touch drag scrolls the page from the header too; only the tour control and panel are exempt.
  if (event.type === "touchmove") {
    return target?.closest(`${TOUR_CONTROL_SELECTOR}, ${SCROLLABLE_PANEL_SELECTOR}`) != null;
  }

  const isOnControl = target?.closest(`${TOUR_CONTROL_SELECTOR}, ${TOUR_SAFE_SELECTOR}`) != null;
  if (!isOnControl) return false;
  return !(event instanceof KeyboardEvent) || CONTROL_KEYS.includes(event.key);
}

/**
 * Returns true when a pointer press may start a scroll, e.g. a scrollbar drag. A tap cannot
 * (touch scrolling arrives as touchmove), nor can a mouse press on a link or button.
 */
export function canPressScroll(event: PointerEvent): boolean {
  if (event.pointerType !== "mouse") return false;
  return !(event.target instanceof Element && event.target.closest("a, button"));
}
