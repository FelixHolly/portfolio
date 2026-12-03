# Felix Hollndonner: Portfolio

Source of [felixhollndonner.com](https://felixhollndonner.com), a portfolio presented as a small
museum. It is built with Angular, Tailwind CSS and three.js.

The same content is available in two views:

- **Gallery**: a guided walk through a 3D museum. Scrolling, the arrow keys, the floor plan or
  the guided tour move the camera from stop to stop. It is the default on desktop-sized screens
  with a mouse and WebGL.
- **Catalogue**: a flat, fast page. It is the default on phones, with reduced motion or data
  saver enabled, and whenever WebGL is unavailable.

`?view=gallery` and `?view=catalogue` force a view. Every stop has its own URL, for example
`/#works/kuechenschelle`.

## Tech stack

- Angular 21 with zoneless change detection and signals
- three.js for the gallery scene, loaded on demand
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

Features are lazy-loaded and do not import from each other. The three.js scene lives in
`features/gallery/scene` behind the `GalleryView` interface, which keeps three.js out of the
initial bundle.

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

Every push to `main` runs the workflow in `.github/workflows/deploy.yml`: lint, test, build, then
publish to the `gh-pages` branch. A weekly scheduled run refreshes the contribution data shown in
the gallery.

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

All code is © Felix Hollndonner. The repository is public for reference; it is not licensed for
reuse.

## Contact

- [LinkedIn](https://www.linkedin.com/in/felixhollndonner/)
- [GitHub](https://github.com/felixhollndonner)
