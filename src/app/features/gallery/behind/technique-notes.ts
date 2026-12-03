import { ROOMS } from "../../../core/place/places";

type RoomId = (typeof ROOMS)[number]["id"];

/** Notes on how each room's scene is built, shown in the panel. Each must match the scene code. */
export const TECHNIQUE_NOTES = {
  entrance: [
    "A frame is drawn only when something changes. Here the dust keeps the hall drawing until you are still for a minute.",
    "The lion is a Draco-compressed 3D scan. Its shadow map is redrawn when it arrives, not every frame.",
  ],
  developer: [
    "The daylight on the walls and the floor is painted, not computed: flat patches with a gradient, merged into one mesh and one draw call. The shade in the corners is made the same way.",
    "Walls, mouldings and ceilings are five meshes, generated in code and coloured per vertex. There is no modelled room file.",
    "Each exhibit has one real spotlight that brightens and narrows as you come near. The plaques are lettered onto a canvas with the page's own fonts.",
  ],
  works: [
    "The lamps come on one after another as you walk in. Until then a black veil dims each picture, because the pictures are unlit and would shine in the dark.",
    "The screenshots are fetched once you leave the entrance. A click is tested with one ray against plain boxes, not against the meshes.",
    "Frames are timed while you walk. If they run late, quality steps down by itself: first the floor mirror, then the pixel ratio, last the statue's shadow.",
  ],
  "visitors-book": [
    "The floor mirror is the room drawn again from under the floor, at half height, and mixed faintly into the stone. A slow device gives it up first. It rests while the wires are shown.",
    "The dark ahead is fog. It begins 9 metres away and has taken everything by 36. For the look back from the Exit it opens to 170.",
    "Shaders compile in the background before the first frame, and again ahead of a step down in quality, so that a walk does not stop to build one.",
  ],
  correspondence: [
    "The window is one canvas texture, a pane for each day of my last year on GitHub, from a snapshot refreshed when the site deploys. The same texture lies on the floor as its light.",
    "Sending the letter drops the envelope on the desk into the letterbox.",
    "The look back from the Exit shifts the lens off its centre and does not turn the camera, so every doorway stays square.",
  ],
} as const satisfies Record<RoomId, readonly string[]>;

function isRoomId(id: string): id is RoomId {
  return Object.hasOwn(TECHNIQUE_NOTES, id);
}

export function notesFor(roomId: string): readonly string[] {
  return isRoomId(roomId) ? TECHNIQUE_NOTES[roomId] : [];
}
