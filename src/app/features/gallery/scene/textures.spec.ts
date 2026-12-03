import { CanvasTexture, RepeatWrapping, SRGBColorSpace, Texture } from "three";
import {
  brushedTexture,
  catalogueCoverTexture,
  coverFit,
  lampshadeTexture,
  LEADED,
  leadedGlassTexture,
  nameBoardTexture,
  paintLeadedGlass,
  paneBox,
  plaqueTexture,
  walnutTexture,
  writtenPageTexture,
} from "./textures";

/** Fraction of pixels in a canvas region whose red channel is above the dark background. */
function inked(
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  width: number,
  height: number
): number {
  const { data } = canvas.getContext("2d")!.getImageData(x, y, width, height);
  let bright = 0;
  for (let index = 0; index < data.length; index += 4) if (data[index] > 90) bright += 1;
  return bright / (width * height);
}

describe("nameBoardTexture", () => {
  it("matches the board's aspect ratio", () => {
    const canvas = nameBoardTexture(["Polypoint AG", "Eurotours"], 2.4).image as HTMLCanvasElement;

    expect(canvas.width / canvas.height).toBeCloseTo(2.4, 1);
  });

  it("draws each name on its own line and leaves the corners dark", () => {
    const canvas = nameBoardTexture(["One", "Two"], 2).image as HTMLCanvasElement;
    const half = canvas.height / 2;

    expect(inked(canvas, 200, 60, canvas.width - 400, half - 60)).toBeGreaterThan(0.005);
    expect(inked(canvas, 200, half, canvas.width - 400, half - 60)).toBeGreaterThan(0.005);
    expect(inked(canvas, 40, 40, 60, 60)).toBe(0);
  });

  it("compresses a long name to fit inside the board", () => {
    const canvas = nameBoardTexture(
      ["A very long company name that would never fit on one line of the board"],
      2.4
    ).image as HTMLCanvasElement;

    expect(inked(canvas, 0, 0, 20, canvas.height)).toBe(0);
    expect(inked(canvas, canvas.width - 20, 0, 20, canvas.height)).toBe(0);
  });

  it("draws an empty board when there are no names", () => {
    const canvas = nameBoardTexture([], 2.4).image as HTMLCanvasElement;

    expect(canvas.width).toBeGreaterThan(0);
    expect(inked(canvas, 100, 100, canvas.width - 200, canvas.height - 200)).toBe(0);
  });
});

describe("plaqueTexture", () => {
  const TOOLS = ["Angular", "TypeScript", "RxJS", "NgRx Signals", "SCSS and Tailwind", "Three.js"];
  const ASPECT = 1.22;
  const canvasOf = (heading: string, lines: readonly string[], rows = 6) =>
    plaqueTexture(heading, lines, rows, ASPECT).image as HTMLCanvasElement;
  /** Ink coverage of each of the `rows` slots in the band below the rule. */
  const band = (canvas: HTMLCanvasElement, rows: number) => {
    const pitch = (canvas.height - 178 - 58) / rows;
    return Array.from({ length: rows }, (_, row) =>
      inked(canvas, 90, Math.round(178 + pitch * row), canvas.width - 180, Math.floor(pitch))
    );
  };

  it("matches the plaque's aspect ratio at a width of at least 1024 px", () => {
    const canvas = canvasOf("Frontend", TOOLS);

    expect(canvas.width / canvas.height).toBeCloseTo(ASPECT, 2);
    expect(canvas.width).toBeGreaterThanOrEqual(1024);
  });

  it("draws the heading with a rule below it and a gap before the first line", () => {
    const canvas = canvasOf("Frontend", TOOLS);

    expect(inked(canvas, 90, 66, canvas.width - 180, 60)).toBeGreaterThan(0.01);
    expect(inked(canvas, canvas.width / 2 - 50, 146, 100, 3)).toBe(1);
    expect(inked(canvas, 40, 128, canvas.width - 80, 14)).toBe(0);
    expect(inked(canvas, 40, 152, canvas.width - 80, 24)).toBe(0);
  });

  it("draws one line per entry", () => {
    const lines = band(canvasOf("Frontend", TOOLS), 6);

    expect(lines.length).toBe(6);
    for (const line of lines) expect(line).toBeGreaterThan(0.01);
  });

  it("keeps long headings and lines clear of the gold border", () => {
    const canvas = canvasOf("Data and operations", [
      "Playwright and Cypress",
      "Accessibility testing",
      "SCSS and Tailwind",
    ]);

    expect(inked(canvas, 34, 34, 50, canvas.height - 68)).toBe(0);
    expect(inked(canvas, canvas.width - 84, 34, 50, canvas.height - 68)).toBe(0);
  });

  it("centers a shorter list in the band at the same font size", () => {
    const full = canvasOf("Frontend", ["Java", "Java", "Java", "Java", "Java", "Java"]);
    const short = canvasOf("Backend", ["Java", "Java"]);
    const lines = band(short, 6);

    expect(short.height).toBe(full.height);
    expect(lines[0]).toBe(0);
    expect(lines[1]).toBe(0);
    expect(lines[4]).toBe(0);
    expect(lines[5]).toBe(0);
    expect(lines[2]).toBeCloseTo(band(full, 6)[2], 6);
    expect(lines[3]).toBeCloseTo(band(full, 6)[3], 6);
  });

  it("compresses a long heading and a long line to fit inside the plaque", () => {
    const canvas = canvasOf(
      "An area with a very long name indeed",
      ["A tool whose name would never fit on one line of a plaque"],
      1
    );

    expect(inked(canvas, 0, 0, 20, canvas.height)).toBe(0);
    expect(inked(canvas, canvas.width - 20, 0, 20, canvas.height)).toBe(0);
    expect(inked(canvas, 30, 60, 50, canvas.height - 120)).toBe(0);
    expect(inked(canvas, canvas.width - 80, 60, 50, canvas.height - 120)).toBe(0);
  });

  it("drops lines beyond the row count and still draws the heading without lines", () => {
    const over = canvasOf("Frontend", [...TOOLS, "One too many"]);
    const empty = canvasOf("Frontend", [], 0);

    expect(band(over, 6)).toEqual(band(canvasOf("Frontend", TOOLS), 6));
    expect(inked(empty, 40, 178, empty.width - 80, empty.height - 228)).toBe(0);
    expect(inked(empty, 90, 66, empty.width - 180, 60)).toBeGreaterThan(0.01);
  });
});

describe("coverFit", () => {
  const texture = (width: number, height: number) => {
    const made = new Texture();
    made.image = { width, height };
    return made;
  };

  it("crops both sides of a wider image and keeps it centered", () => {
    const wide = texture(2000, 1000);
    coverFit(wide, 1);

    expect(wide.repeat.x).toBeCloseTo(0.5, 6);
    expect(wide.repeat.y).toBe(1);
    expect(wide.offset.x).toBeCloseTo(0.25, 6);
  });

  it("crops the bottom of a taller image and keeps its top", () => {
    const tall = texture(1000, 2000);
    coverFit(tall, 1);

    expect(tall.repeat.y).toBeCloseTo(0.5, 6);
    expect(tall.repeat.x).toBe(1);
    expect(tall.offset.y).toBeCloseTo(0.5, 6);
  });

  it("uses the given image aspect for sources without width and height, such as video", () => {
    const film = new Texture();
    film.image = { videoWidth: 2000, videoHeight: 1000 };
    coverFit(film, 1, 2);

    expect(film.repeat.x).toBeCloseTo(0.5, 6);
    expect(film.repeat.y).toBe(1);
    expect(film.offset.x).toBeCloseTo(0.25, 6);
  });

  it("leaves an image with the plane's aspect ratio uncropped", () => {
    const exact = texture(1600, 1000);
    coverFit(exact, 1.6);

    expect(exact.repeat.x).toBeCloseTo(1, 6);
    expect(exact.repeat.y).toBeCloseTo(1, 6);
  });
});

describe("furniture textures", () => {
  const canvasOf = (texture: CanvasTexture) => texture.image as HTMLCanvasElement;
  const pixels = (canvas: HTMLCanvasElement) =>
    canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
  /** Red channel at a pixel; these textures are opaque. */
  const level = (data: Uint8ClampedArray, canvas: HTMLCanvasElement, x: number, y: number) =>
    data[(y * canvas.width + x) * 4];
  /** Mean value of one channel across a row of pixels. */
  function row(canvas: HTMLCanvasElement, y: number, channel = 0): number {
    const data = pixels(canvas);
    let sum = 0;
    for (let x = 0; x < canvas.width; x++) sum += data[(y * canvas.width + x) * 4 + channel];
    return sum / canvas.width;
  }
  /**
   * Mean red difference between each pixel and the one `dx`, `dy` away, wrapping at the edges.
   * `only` restricts it to one column or row.
   */
  function change(
    canvas: HTMLCanvasElement,
    dx: number,
    dy: number,
    only: { x?: number; y?: number } = {}
  ): number {
    const data = pixels(canvas);
    let sum = 0;
    let count = 0;
    for (let y = only.y ?? 0; y <= (only.y ?? canvas.height - 1); y++) {
      for (let x = only.x ?? 0; x <= (only.x ?? canvas.width - 1); x++) {
        sum += Math.abs(
          level(data, canvas, x, y) -
            level(data, canvas, (x + dx) % canvas.width, (y + dy) % canvas.height)
        );
        count += 1;
      }
    }
    return sum / count;
  }

  it("keeps tiling textures at most 512 px and repeating on both axes", () => {
    for (const texture of [walnutTexture(), brushedTexture(), lampshadeTexture()]) {
      expect(texture.wrapS).toBe(RepeatWrapping);
      expect(texture.wrapT).toBe(RepeatWrapping);
      expect(canvasOf(texture).width).toBeLessThanOrEqual(512);
      expect(canvasOf(texture).height).toBeLessThanOrEqual(512);
    }
  });

  it("draws identical walnut and handwriting on every call", () => {
    expect(pixels(canvasOf(walnutTexture()))).toEqual(pixels(canvasOf(walnutTexture())));
    expect(pixels(canvasOf(writtenPageTexture()))).toEqual(pixels(canvasOf(writtenPageTexture())));
  });

  it("runs the walnut grain vertically", () => {
    const canvas = canvasOf(walnutTexture());

    expect(change(canvas, 1, 0)).toBeGreaterThan(change(canvas, 0, 1) * 4);
    expect(change(canvas, 1, 0)).toBeGreaterThan(1);
  });

  it("tiles the walnut without visible seams", () => {
    const canvas = canvasOf(walnutTexture());

    expect(change(canvas, 1, 0, { x: canvas.width - 1 })).toBeLessThan(change(canvas, 1, 0) * 2.5);
    expect(change(canvas, 0, 1, { y: canvas.height - 1 })).toBeLessThan(
      change(canvas, 0, 1) * 2.5 + 1
    );
  });

  it("keeps the walnut a dark, warm brown", () => {
    const canvas = canvasOf(walnutTexture());
    const mean = [0, 1, 2].map((channel) => {
      let sum = 0;
      for (let y = 0; y < canvas.height; y += 8) sum += row(canvas, y, channel);
      return sum / (canvas.height / 8);
    });

    expect(mean[0]).toBeGreaterThan(mean[1] * 1.3);
    expect(mean[1]).toBeGreaterThan(mean[2] * 1.2);
    expect(mean[0]).toBeLessThan(120);
  });

  it("draws brushed metal light enough to multiply, brightest in a band near the top", () => {
    const canvas = canvasOf(brushedTexture());
    const band = row(canvas, Math.round(canvas.height * 0.2));

    expect(band).toBeGreaterThan(row(canvas, 0) + 15);
    expect(band).toBeGreaterThan(row(canvas, canvas.height - 1) + 40);
    expect(
      pixels(canvas)
        .filter((_, index) => index % 4 === 0)
        .every((value) => value > 150)
    ).toBeTrue();
  });

  it("makes the lampshade brightest around the bulb and darker at both rims", () => {
    const canvas = canvasOf(lampshadeTexture());
    const bulb = row(canvas, Math.round(canvas.height * 0.58), 1);

    expect(bulb).toBeGreaterThan(row(canvas, 0, 1) + 60);
    expect(bulb).toBeGreaterThan(row(canvas, canvas.height - 1, 1) + 50);
  });

  it("draws handwriting inside the page margins", () => {
    const canvas = canvasOf(writtenPageTexture());
    const data = pixels(canvas);
    const ink = (x: number, y: number, width: number, height: number) => {
      let dark = 0;
      for (let py = y; py < y + height; py++)
        for (let px = x; px < x + width; px++) if (level(data, canvas, px, py) < 150) dark += 1;
      return dark / (width * height);
    };

    expect(ink(0, 0, canvas.width, canvas.height)).toBeGreaterThan(0.01);
    expect(ink(0, 0, canvas.width, canvas.height)).toBeLessThan(0.15);
    expect(ink(0, 0, 24, canvas.height)).toBe(0);
    expect(ink(canvas.width - 20, 0, 20, canvas.height)).toBe(0);
    expect(ink(0, 0, canvas.width, 50)).toBe(0);
    expect(ink(0, canvas.height - 50, canvas.width, 50)).toBe(0);
  });
});

describe("leaded glass", () => {
  const QUIET = "#5f6268";
  const PALE = "#948c78";
  const BUSIEST = "#d2a842";
  const quietRow = [QUIET, QUIET, QUIET, QUIET, QUIET, QUIET, QUIET];
  /** Three weeks: the busiest day on the first Saturday, a low one on the last Sunday. */
  const TINTS = [[...quietRow.slice(0, 6), BUSIEST], quietRow, [PALE, ...quietRow.slice(1)]];

  function glazed(tints: readonly (readonly string[])[] = TINTS): HTMLCanvasElement {
    const texture = leadedGlassTexture();
    paintLeadedGlass(texture, tints);
    return texture.image as HTMLCanvasElement;
  }
  /** RGB at the center of a pane. */
  function pane(canvas: HTMLCanvasElement, row: number, column: number): number[] {
    const [x, y, width, height] = paneBox(row, column);
    return Array.from(
      canvas
        .getContext("2d")!
        .getImageData(x + width / 2, y + height / 2, 1, 1)
        .data.slice(0, 3)
    );
  }
  const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const light = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  it("sizes the canvas to seven panes across and one row per week", () => {
    const canvas = glazed();

    expect(canvas.width).toBe(7 * LEADED.across);
    expect(canvas.height).toBe(3 * LEADED.down);
    expect(glazed(Array.from({ length: 53 }, () => quietRow)).height).toBe(53 * LEADED.down);
  });

  it("puts the first week at the top and Sunday on the left", () => {
    const canvas = glazed();
    const gold = ([r, , b]: number[]) => r - b;

    expect(paneBox(0, 0).slice(0, 2)).toEqual([LEADED.lead, LEADED.lead]);
    expect(paneBox(2, 6)[1]).toBeGreaterThan(paneBox(0, 6)[1]);
    expect(gold(pane(canvas, 0, 6)))
      .withContext("the busiest day, top right")
      .toBeGreaterThan(100);
    expect(gold(pane(canvas, 2, 0)))
      .withContext("the pale day, bottom left")
      .toBeGreaterThan(15);
    expect(gold(pane(canvas, 2, 6)))
      .withContext("a quiet day")
      .toBeLessThan(5);
  });

  it("paints quiet days cool grey and the busiest day a much lighter gold", () => {
    const canvas = glazed();
    const [quiet, busiest] = [pane(canvas, 1, 3), pane(canvas, 0, 6)];

    expect(quiet[2]).withContext("a quiet pane is a cool grey").toBeGreaterThanOrEqual(quiet[0]);
    expect(busiest[0] - busiest[2])
      .withContext("the busiest is gold")
      .toBeGreaterThan(100);
    expect(light(busiest)).toBeGreaterThan(light(quiet) * 1.5);
  });

  it("keeps each pane within the random variation of its tint", () => {
    const canvas = glazed();
    const most = 255 * LEADED.uneven + 2;

    TINTS.forEach((row, at) => {
      row.forEach((tint, column) => {
        const painted = pane(canvas, at, column);
        parts(tint).forEach((part, channel) =>
          expect(Math.abs(painted[channel] - part))
            .withContext(`${tint} in row ${at}`)
            .toBeLessThanOrEqual(most)
        );
      });
    });
  });

  it("separates the panes with lead on every side", () => {
    const canvas = glazed();
    const context = canvas.getContext("2d")!;
    const at = (x: number, y: number) =>
      Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3));
    const lead = parts(LEADED.color);

    expect(at(0, 16)).toEqual(lead);
    expect(at(LEADED.across, 16)).withContext("between two panes of a week").toEqual(lead);
    expect(at(32, LEADED.down)).withContext("between two weeks").toEqual(lead);
    expect(at(canvas.width - 1, canvas.height - 1)).toEqual(lead);
    expect(light(at(32, 16))).toBeGreaterThan(light(lead) * 4);
  });

  it("paints identical glass on every call", () => {
    const data = (canvas: HTMLCanvasElement) =>
      Array.from(canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data);

    expect(data(glazed())).toEqual(data(glazed()));
  });

  it("flags the texture for upload after painting", () => {
    const texture = leadedGlassTexture();
    const before = texture.version;

    paintLeadedGlass(texture, TINTS);

    expect(texture.version).toBeGreaterThan(before);
    expect(texture.colorSpace).toBe("srgb");
  });
});

describe("catalogueCoverTexture", () => {
  const ASPECT = 0.21 / 0.297;
  const cover = (owner = "Felix Hollndonner") =>
    catalogueCoverTexture(owner, ASPECT).image as HTMLCanvasElement;
  /** Fraction of opaque pixels in a region given in fractions of the canvas size. */
  function lettered(
    canvas: HTMLCanvasElement,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number
  ): number {
    const [x, y] = [Math.round(fromX * canvas.width), Math.round(fromY * canvas.height)];
    const [width, height] = [
      Math.round(toX * canvas.width) - x,
      Math.round(toY * canvas.height) - y,
    ];
    const { data } = canvas.getContext("2d")!.getImageData(x, y, width, height);
    let inked = 0;
    for (let index = 3; index < data.length; index += 4) if (data[index] > 128) inked += 1;
    return inked / (width * height);
  }

  it("matches the cover's aspect ratio", () => {
    const canvas = cover();

    expect(canvas.width / canvas.height).toBeCloseTo(ASPECT, 2);
  });

  it("is transparent everywhere except the lettering", () => {
    const canvas = cover();

    expect(lettered(canvas, 0, 0, 1, 0.06)).toBe(0);
    expect(lettered(canvas, 0, 0.94, 1, 1)).toBe(0);
    expect(lettered(canvas, 0, 0, 1, 1)).toBeLessThan(0.2);
  });

  it("draws a large title, a small heading at the top and the owner at the foot", () => {
    const canvas = cover();

    expect(lettered(canvas, 0.2, 0.38, 0.8, 0.68)).toBeGreaterThan(0.08);
    expect(lettered(canvas, 0.15, 0.1, 0.85, 0.16)).toBeGreaterThan(0.03);
    expect(lettered(canvas, 0.15, 0.85, 0.85, 0.91)).toBeGreaterThan(0.03);
    expect(lettered(canvas, 0.2, 0.24, 0.8, 0.3))
      .withContext("gap between the heading and the title")
      .toBe(0);
    expect(lettered(canvas, 0.2, 0.74, 0.8, 0.8))
      .withContext("gap between the title and the owner")
      .toBe(0);
  });

  it("draws a short centered rule under the heading", () => {
    const canvas = cover();

    expect(lettered(canvas, 0.44, 0.198, 0.56, 0.206)).toBeGreaterThan(0.3);
    expect(lettered(canvas, 0, 0.19, 0.4, 0.21)).toBe(0);
    expect(lettered(canvas, 0.6, 0.19, 1, 0.21)).toBe(0);
  });

  it("uses dark ink", () => {
    const canvas = cover();
    const { data } = canvas
      .getContext("2d")!
      .getImageData(
        0,
        Math.round(canvas.height * 0.38),
        canvas.width,
        Math.round(canvas.height * 0.3)
      );
    let darkest = 255;
    let lightest = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] < 250) continue;
      const brightness = Math.max(data[index], data[index + 1], data[index + 2]);
      darkest = Math.min(darkest, brightness);
      lightest = Math.max(lightest, brightness);
    }

    expect(lightest).toBeLessThan(60);
    expect(darkest).toBeLessThan(40);
  });

  it("keeps a very long name inside the margins", () => {
    const canvas = cover(
      "A very long name that would never fit across the cover of a slim catalogue"
    );

    expect(lettered(canvas, 0, 0, 0.06, 1)).toBe(0);
    expect(lettered(canvas, 0.94, 0, 1, 1)).toBe(0);
    expect(lettered(canvas, 0.15, 0.85, 0.85, 0.91)).toBeGreaterThan(0.03);
  });

  it("renders the same name identically and a different name differently", () => {
    const foot = (canvas: HTMLCanvasElement) => lettered(canvas, 0.08, 0.85, 0.92, 0.91);

    expect(foot(cover("Felix Hollndonner"))).toBe(foot(cover("Felix Hollndonner")));
    expect(foot(cover("F H"))).toBeLessThan(foot(cover("Felix Hollndonner")));
  });

  it("is an sRGB texture with 8x anisotropic filtering", () => {
    const texture = catalogueCoverTexture("Felix Hollndonner", ASPECT);

    expect(texture.colorSpace).toBe(SRGBColorSpace);
    expect(texture.anisotropy).toBe(8);
  });
});
