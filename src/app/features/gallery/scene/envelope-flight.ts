import { Group, MathUtils, Vector3 } from "three";
import { Palette } from "./building";
import { envelope } from "./exhibits";
import { DESK_TOP } from "./furniture";
import { HANG_Z, LETTERBOX } from "./layout";

const FLIGHT_MS = 1700;
/** Share of the flight spent rising to the slot; the rest slides the envelope in. */
const RISE_SHARE = 0.72;
/** Envelope rest position in the desk's local coordinates, and its extra yaw in radians. */
const AT_REST = { x: 0.34, y: DESK_TOP + 0.005, z: 0.16, turn: 0.3 } as const;
/** Distance in front of the letterbox where the envelope stops rising and starts sliding in. */
const SLOT_APPROACH = 0.14;

/** The envelope on the writing desk, and its flight into the letterbox when a letter is sent. */
export class EnvelopeFlight {
  readonly envelope: Group;
  private readonly restPosition: Vector3;
  private readonly restYaw: number;
  /** Control point of the arc, above and in front of both the desk and the letterbox. */
  private readonly peak: Vector3;
  private readonly slotApproach = new Vector3(
    LETTERBOX.x,
    LETTERBOX.y + LETTERBOX.slotRise,
    HANG_Z + LETTERBOX.depth + SLOT_APPROACH
  );
  private flightStart: number | null = null;

  constructor(palette: Palette, desk: Group) {
    desk.updateMatrixWorld();
    this.restPosition = desk.localToWorld(new Vector3(AT_REST.x, AT_REST.y, AT_REST.z));
    this.restYaw = desk.rotation.y + AT_REST.turn;
    this.peak = new Vector3(
      (this.restPosition.x + this.slotApproach.x) / 2,
      this.slotApproach.y + 0.3,
      Math.max(this.restPosition.z, this.slotApproach.z) + 0.25
    );
    this.envelope = envelope(palette);
    this.resetToDesk();
  }

  /** Starts the flight at `now`. With `instant` (reduced motion) the envelope just disappears. */
  send(now: number, instant: boolean): void {
    this.resetToDesk();
    if (instant) {
      this.envelope.visible = false;
    } else {
      this.flightStart = now;
    }
  }

  /** Moves the envelope along its flight. Returns true while it is still moving. */
  update(now: number): boolean {
    if (this.flightStart === null) return false;
    const t = Math.min((now - this.flightStart) / FLIGHT_MS, 1);
    const rise = MathUtils.smootherstep(t / RISE_SHARE, 0, 1);
    const slide = MathUtils.smootherstep((t - RISE_SHARE) / (1 - RISE_SHARE), 0, 1);

    // Quadratic Bezier from the desk over `peak` to the slot, then a straight slide into the box
    const position = this.envelope.position;
    position.copy(this.restPosition).multiplyScalar((1 - rise) * (1 - rise));
    position
      .addScaledVector(this.peak, 2 * rise * (1 - rise))
      .addScaledVector(this.slotApproach, rise * rise);
    position.z -= slide * (LETTERBOX.depth + SLOT_APPROACH);
    this.envelope.rotation.y = this.restYaw * (1 - rise);

    if (t >= 1) {
      this.envelope.visible = false;
      this.flightStart = null;
    }
    return t < 1;
  }

  private resetToDesk(): void {
    this.flightStart = null;
    this.envelope.visible = true;
    this.envelope.position.copy(this.restPosition);
    this.envelope.rotation.set(0, this.restYaw, 0);
  }
}
