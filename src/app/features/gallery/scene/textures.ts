import { CanvasTexture, RepeatWrapping, SRGBColorSpace, Texture } from "three";

export interface Inscription {
  text: string;
  font: string;
  color: string;
  /** Canvas size in pixels; the plane it is mapped on sets the size in the scene. */
  width: number;
  height: number;
  /** CSS letter-spacing value. */
  spacing?: string;
}

type DrawCallback = (context: CanvasRenderingContext2D, width: number, height: number) => void;

function setLetterSpacing(context: CanvasRenderingContext2D, spacing: string): void {
  // Browsers without canvas letterSpacing render the text without tracking
  if ("letterSpacing" in context) context.letterSpacing = spacing;
}

/** Single-line wall lettering drawn with the web fonts, so that it matches the HTML text. */
export function inscriptionTexture(inscription: Inscription): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = inscription.width;
  canvas.height = inscription.height;

  const context = canvas.getContext("2d");
  if (context) {
    context.font = inscription.font;
    context.fillStyle = inscription.color;
    context.textAlign = "center";
    context.textBaseline = "middle";
    setLetterSpacing(context, inscription.spacing ?? "0px");
    context.fillText(inscription.text, canvas.width / 2, canvas.height / 2, canvas.width * 0.96);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Dark board texture `width` pixels wide with a thin gold border; `draw` adds the lettering. */
function boardTexture(width: number, aspect: number, draw: DrawCallback): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.round(width / aspect);

  const context = canvas.getContext("2d");
  if (context) {
    const { height } = canvas;
    context.fillStyle = "#17171b";
    context.fillRect(0, 0, width, height);
    context.strokeStyle = "rgba(199, 164, 74, 0.5)";
    context.lineWidth = 3;
    context.strokeRect(26, 26, width - 52, height - 52);
    context.textAlign = "center";
    context.textBaseline = "middle";
    draw(context, width, height);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Names in gold, one per line, on a dark board; `aspect` is the board's width / height. */
export function nameBoardTexture(names: readonly string[], aspect: number): CanvasTexture {
  return boardTexture(1536, aspect, (context, width, height) => {
    const lineHeight = (height - 120) / names.length;
    context.font = `500 ${Math.round(Math.min(lineHeight * 0.5, 132))}px "Boska", Georgia, serif`;
    context.fillStyle = "#d9b85c";
    setLetterSpacing(context, "0.22em");
    names.forEach((name, index) => {
      const y = 60 + lineHeight * (index + 0.5) + 6;
      context.fillText(name.toUpperCase(), width / 2, y, width - 180);
    });
  });
}

/** Plaque layout in pixels on a 1024 px wide canvas: heading, rule, and the band for lines. */
const PLAQUE_LAYOUT = {
  heading: 96,
  rule: 146,
  ruleHalf: 56,
  linesFrom: 178,
  foot: 58,
  inset: 84,
} as const;

/**
 * Plaque with an uppercase heading over a gold rule, then one line per entry. The band below the
 * rule has `rows` slots; a shorter list is centered vertically in it.
 */
export function plaqueTexture(
  heading: string,
  lines: readonly string[],
  rows: number,
  aspect: number
): CanvasTexture {
  return boardTexture(1024, aspect, (context, width, height) => {
    const maxWidth = width - PLAQUE_LAYOUT.inset * 2;
    const slots = Math.max(rows, 1);

    context.font = '400 54px "JetBrains Mono", monospace';
    context.fillStyle = "#d9b85c";
    setLetterSpacing(context, "0.08em");
    context.fillText(heading.toUpperCase(), width / 2, PLAQUE_LAYOUT.heading, maxWidth);
    const { rule, ruleHalf } = PLAQUE_LAYOUT;
    context.fillRect(width / 2 - ruleHalf, rule, ruleHalf * 2, 3);

    const shown = lines.slice(0, slots);
    const lineHeight = (height - PLAQUE_LAYOUT.linesFrom - PLAQUE_LAYOUT.foot) / slots;
    const firstTop = PLAQUE_LAYOUT.linesFrom + ((slots - shown.length) * lineHeight) / 2;
    context.font = `500 ${Math.round(Math.min(lineHeight * 0.78, 140))}px "Boska", Georgia, serif`;
    context.fillStyle = "#e8e5de";
    setLetterSpacing(context, "0.01em");
    shown.forEach((line, index) => {
      context.fillText(line, width / 2, firstTop + lineHeight * (index + 0.5), maxWidth);
    });
  });
}

/**
 * Leaded glass in canvas pixels: cell size of a pane including its lead, lead width on each side,
 * lead color, and the maximum random brightness variation of a pane.
 */
export const LEADED = { across: 64, down: 32, lead: 2, color: "#0e0e10", uneven: 0.06 } as const;

/** Glass rectangle of the pane at `row` and `column`, with row 0 at the top of the canvas. */
export function paneBox(
  row: number,
  column: number
): [x: number, y: number, width: number, height: number] {
  const { across, down, lead } = LEADED;
  return [column * across + lead, row * down + lead, across - lead * 2, down - lead * 2];
}

/** Empty leaded-glass texture; `paintLeadedGlass` fills it before it is first drawn. */
export function leadedGlassTexture(): CanvasTexture {
  const texture = new CanvasTexture(document.createElement("canvas"));
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Paints one row of panes per row of `tints`, top first, each pane in its color between lead. */
export function paintLeadedGlass(
  texture: CanvasTexture,
  tints: readonly (readonly string[])[]
): void {
  const canvas = texture.image as HTMLCanvasElement;
  canvas.width = LEADED.across * Math.max(...tints.map((row) => row.length), 1);
  canvas.height = LEADED.down * Math.max(tints.length, 1);

  const context = canvas.getContext("2d");
  if (context) {
    const random = seededRandom(53);
    context.fillStyle = LEADED.color;
    context.fillRect(0, 0, canvas.width, canvas.height);
    tints.forEach((row, rowIndex) => {
      row.forEach((tint, column) => {
        const box = paneBox(rowIndex, column);
        context.fillStyle = tint;
        context.fillRect(...box);
        const rgb = random() < 0.5 ? "255, 255, 255" : "0, 0, 0";
        context.fillStyle = `rgba(${rgb}, ${random() * LEADED.uneven})`;
        context.fillRect(...box);
      });
    });
  }
  texture.needsUpdate = true;
}

/** Catalogue cover layout on a 512 px wide canvas: y positions as fractions, inset in pixels. */
const COVER_LAYOUT = { head: 0.13, rule: 0.2, title: 0.53, foot: 0.88, inset: 44 } as const;

/**
 * Catalogue cover lettering on a transparent canvas, laid over a lit cover mesh. `aspect` is the
 * cover's width / height.
 */
export function catalogueCoverTexture(owner: string, aspect: number): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = Math.round(canvas.width / aspect);

  const context = canvas.getContext("2d");
  if (context) {
    const { width, height } = canvas;
    const maxWidth = width - COVER_LAYOUT.inset * 2;
    context.textAlign = "center";
    context.textBaseline = "middle";

    context.font = '400 27px "JetBrains Mono", monospace';
    context.fillStyle = "#2a2114";
    setLetterSpacing(context, "0.14em");
    context.fillText("EXHIBITION CATALOGUE", width / 2, height * COVER_LAYOUT.head, maxWidth);
    context.fillText(owner.toUpperCase(), width / 2, height * COVER_LAYOUT.foot, maxWidth);
    context.fillStyle = "#8a6a1c";
    context.fillRect(width / 2 - 36, height * COVER_LAYOUT.rule, 72, 3);

    context.font = '500 250px "Boska", Georgia, serif';
    context.fillStyle = "#1c1a19";
    setLetterSpacing(context, "0.02em");
    context.fillText("CV", width / 2, height * COVER_LAYOUT.title, maxWidth);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Crops a texture to a plane's proportions like CSS `object-fit: cover`, keeping the top of the
 * image. Pass `imageAspect` for sources without their own width and height, such as video.
 */
export function coverFit(
  texture: Texture,
  planeAspect: number,
  imageAspect = aspectOf(texture)
): void {
  if (imageAspect > planeAspect) {
    texture.repeat.set(planeAspect / imageAspect, 1);
    texture.offset.set((1 - texture.repeat.x) / 2, 0);
  } else {
    texture.repeat.set(1, imageAspect / planeAspect);
    texture.offset.set(0, 1 - texture.repeat.y);
  }
}

function aspectOf(texture: Texture): number {
  const image = texture.image as { width: number; height: number };
  return image.width / image.height;
}

/** Deterministic pseudo-random numbers in [0, 1) (mulberry32), so textures match on every load. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Repeating sRGB canvas texture of the given size, drawn by `draw`. */
function tilingTexture(width: number, height: number, draw: DrawCallback): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (context) draw(context, width, height);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

const WALNUT_BROAD_STREAKS = 14;

/** Straight-grained walnut, with the grain running up the canvas. */
export function walnutTexture(): CanvasTexture {
  return tilingTexture(256, 512, (context, width, height) => {
    const random = seededRandom(11);
    context.fillStyle = "#5e3d28";
    context.fillRect(0, 0, width, height);

    for (let streak = 0; streak < 120; streak++) {
      const x = random() * width;
      const sway = 1 + random() * 3.5;
      // Whole sine periods only, so that each streak tiles vertically
      const waves = 1 + Math.floor(random() * 2);
      const phase = random() * Math.PI * 2;
      // A few broad, faint bands give the wood its figure; the rest are fine grain lines
      const isBroad = streak < WALNUT_BROAD_STREAKS;
      const isDark = isBroad || random() < 0.62;
      let strength: number;
      if (isBroad) strength = 0.05 + random() * 0.06;
      else if (isDark) strength = 0.06 + random() * 0.16;
      else strength = 0.04 + random() * 0.08;
      context.strokeStyle = isDark
        ? `rgba(34, 18, 9, ${strength})`
        : `rgba(170, 118, 74, ${strength})`;
      context.lineWidth = isBroad ? 10 + random() * 22 : 0.6 + random() * 1.8;

      for (const offset of [-width, 0, width]) {
        context.beginPath();
        for (let y = 0; y <= height; y += 16) {
          const wave = Math.sin((y / height) * Math.PI * 2 * waves + phase);
          context.lineTo(x + offset + wave * sway, y);
        }
        context.stroke();
      }
    }
  });
}

/**
 * Brushed-metal sheen to multiply over the base color: a light band near the top and fine
 * horizontal streaks. It stands in for reflections, as the scene has no environment map.
 */
export function brushedTexture(): CanvasTexture {
  return tilingTexture(64, 256, (context, width, height) => {
    const sheen = context.createLinearGradient(0, 0, 0, height);
    sheen.addColorStop(0, "#d9d9d9");
    sheen.addColorStop(0.2, "#ffffff");
    sheen.addColorStop(0.5, "#d4d4d4");
    sheen.addColorStop(1, "#b2b2b2");
    context.fillStyle = sheen;
    context.fillRect(0, 0, width, height);

    const random = seededRandom(23);
    for (let y = 0; y < height; y++) {
      context.fillStyle =
        random() < 0.5
          ? `rgba(255, 255, 255, ${random() * 0.07})`
          : `rgba(0, 0, 0, ${random() * 0.07})`;
      context.fillRect(0, y, width, 1);
    }
  });
}

/**
 * Fabric lampshade lit from inside: brightest around the bulb, darker towards both rims. The
 * bottom edge of the canvas is the shade's lower rim.
 */
export function lampshadeTexture(): CanvasTexture {
  return tilingTexture(128, 128, (context, width, height) => {
    const lit = context.createLinearGradient(0, height, 0, 0);
    lit.addColorStop(0, "#b9813c");
    lit.addColorStop(0.12, "#e9bb6c");
    lit.addColorStop(0.42, "#ffe7b0");
    lit.addColorStop(0.78, "#e2ad5e");
    lit.addColorStop(1, "#a9753a");
    context.fillStyle = lit;
    context.fillRect(0, 0, width, height);

    const random = seededRandom(5);
    for (let x = 0; x < width; x += 2) {
      context.fillStyle = `rgba(120, 70, 20, ${0.03 + random() * 0.09})`;
      context.fillRect(x, 0, 1, height);
    }
  });
}

/** A sheet of paper with nine lines of scribbled handwriting. */
export function writtenPageTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 352;

  const context = canvas.getContext("2d");
  if (context) {
    const random = seededRandom(41);
    context.fillStyle = "#d8d2c3";
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.strokeStyle = "rgba(40, 33, 26, 0.8)";
    context.lineWidth = 2;
    context.lineCap = "round";
    for (let line = 0; line < 9; line++) {
      const y = 62 + line * 28;
      const lineEnd = line === 8 ? 120 : 190 + random() * 34;
      let x = line === 0 ? 34 : 30 + random() * 6;
      while (x < lineEnd) {
        const wordLength = Math.min(10 + random() * 26, lineEnd - x + 4);
        context.beginPath();
        context.moveTo(x, y);
        for (let step = 4; step <= wordLength; step += 4) {
          context.lineTo(x + step, y + (random() - 0.5) * 5);
        }
        context.stroke();
        x += wordLength + 7;
      }
    }
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
