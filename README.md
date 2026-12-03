# Felix Hollndonner: Portfolio

[![Deploy](https://github.com/FelixHolly/treejs-portfolio/actions/workflows/deploy.yml/badge.svg)](https://github.com/FelixHolly/treejs-portfolio/actions/workflows/deploy.yml)

Source of [felixhollndonner.com](https://felixhollndonner.com), a portfolio presented as a small
museum that you walk through in the browser. Built with Angular, three.js and Tailwind CSS.

[![The entrance of the gallery view](docs/screenshots/gallery-entrance.webp)](https://felixhollndonner.com)

## Two views of one collection

- **Gallery**: a guided walk through a 3D museum. Scrolling, the arrow keys, the floor plan or
  the guided tour move the camera from stop to stop. It is the default on desktop-sized screens
  with a mouse and WebGL.
- **Catalogue**: a flat, fast page with the same content. It is the default on phones, with
  reduced motion or data saver enabled, and whenever WebGL is unavailable.

`?view=gallery` and `?view=catalogue` force a view. Every stop has its own URL, for example
`/#works/kuechenschelle`.

| A work in Room II | The same stop in the "Behind the wall" view |
| --- | --- |
| ![A framed work with its wall label](docs/screenshots/gallery-work.webp) | ![Wireframe view with render statistics](docs/screenshots/gallery-wireframe.webp) |

## Engineering highlights

- **Scroll-driven camera.** The page is an ordinary scrolling document. The scroll position is
  mapped to a position on a fixed camera route, so native scrolling, keyboard navigation, URL
  hashes and the browser's Back button all work.
- **Accessible by construction.** Every stop is real HTML over the canvas, with headings, focus
  management, a live region and full keyboard navigation. With reduced motion, the camera cuts
  between stops instead of gliding.
- **three.js stays out of the initial bundle.** The scene is lazy-loaded behind a small
  interface (`GalleryView`); the initial download is about 90 kB compressed.
- **Adaptive rendering.** The scene renders on demand, measures its frame times and steps down
  through quality tiers on slow devices. If it still cannot keep up, the site offers the
  catalogue instead.
- **Typed content.** Both views render from the same typed content files in `core/content`.
- **Tested.** About 1,900 unit specs run in headless Chrome with WebGL, including the scene code.
  Linting, formatting and tests run in CI before every deploy.

## Tech stack

- Angular 21 with zoneless change detection and signals
- three.js for the gallery scene
- Tailwind CSS and SCSS
- Jasmine and Karma for unit tests
- GitHub Actions and GitHub Pages for deployment

## Project structure

```
src/app/
  core/       app-wide services, typed content and view selection
  shared/     reusable components and utilities, independent of any feature
  features/
    gallery/         the 3D view: page component, scene, tour, sound
    catalogue/       the flat view
    privacy-policy/
scripts/      build-time script that refreshes the GitHub contribution data
```

Features are lazy-loaded and do not import from each other.

## Development

```bash
npm install
npm start          # dev server on http://localhost:4200
npm run build      # production build in dist/
```

## Quality checks

```bash
npm run lint
npm run format:check
npm test -- --watch=false --browsers=ChromeHeadlessWebGL
```

The scene specs need WebGL, which the `ChromeHeadlessWebGL` launcher provides.

## Deployment

Every push to `main` runs the workflow in `.github/workflows/deploy.yml`: lint, format check,
test, build, then publish to the `gh-pages` branch. A weekly scheduled run refreshes the
contribution data shown in the gallery.

The site is served from the root of its own domain, so the base href is `/`.

## Credits

- Lion statue model ("Löwe") by
  [noe-3d.at](https://sketchfab.com/3d-models/lowe-3396c1f61742469ea956b1320d22eb95),
  [CC0](https://creativecommons.org/publicdomain/zero/1.0/).
- Boska and General Sans by Indian Type Foundry, under the
  [Fontshare free font licence](https://www.fontshare.com/licenses/itf-ffl).
- JetBrains Mono by JetBrains, under the
  [SIL Open Font License 1.1](https://github.com/JetBrains/JetBrainsMono/blob/master/OFL.txt).

## License

© Felix Hollndonner, all rights reserved. The repository is public for reference and is not
licensed for reuse; see [LICENSE](LICENSE).

## Contact

- [LinkedIn](https://www.linkedin.com/in/felixhollndonner/)
- [GitHub](https://github.com/FelixHolly)
