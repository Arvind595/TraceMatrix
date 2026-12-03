# TraceMatrix

TraceMatrix is a browser-based workbench for reconstructing PCB connectivity from fabrication artwork or board photos. Import a board, trace and clean up its copper, place component pins, then inspect the resulting nets and export an editable KiCad schematic.

![TraceMatrix editing the four-layer sensor interface demo](docs/workspace.png)

## Run locally

With Node.js 18 or later, run the following from this repository.

```sh
npm start
```

Open **http://127.0.0.1:4173/**. The server listens on the loopback interface. Set the `PORT` environment variable to choose another port. The app also works on a standard static HTTP server. Fonts, demos and geometry libraries are bundled, so local use works offline. Opening `index.html` directly with a `file://` URL can prevent browsers from loading its JavaScript modules.

Projects autosave in IndexedDB for the current browser and site origin. **Export → TraceMatrix project** downloads a portable JSON backup with the templates and editable geometry. **Import files** restores it as a separate project. Board files are processed on the device.

## Reconstruct a board

1. **Choose the source.** For Gerbers, extract the archive, select the copper and matching plated drill files together, then map the layers. Choose editable artwork or reference graphics. For a two-sided board, import front and back PNG, JPEG or WebP images, enter their physical width and mirror the back image into the top view.
2. **Align references.** Select an image in the layer stack and set its physical width, X/Y offset, rotation and opacity. Register both sides against the same holes or fiducials. Start with photos taken perpendicular to the board.
3. **Estimate and refine copper.** Auto trace detects connected pixel regions using a brightness threshold. Preview the estimate before applying it. Drag vertices to refine the boundaries, draw missing tracks, or select **Cut copper area** and outline a false bridge. Complete drawings with Enter or a double-click. Undo and redo are available throughout an editing session.
4. **Identify parts and through connections.** Place generic resistors, capacitors, diodes, LEDs, inductors, NPN transistors, headers or ICs. Set the reference and value. **Edit pin layout** lets you rotate the footprint, align individual pads and mark through-hole pins. ICs and connectors support 1–128 pins. Place through vias where plating connects layers.
5. **Review and export.** Name copper or individual component pins in the inspector. The netlist follows physical contact, layer by layer. Selecting a net highlights its members on the PCB. Equal labels on disconnected copper and conflicting labels on touching copper produce review notes. Schematic exports use generic symbols, wire stubs and matching net labels.

| Export | Contents |
| --- | --- |
| `.tracematrix.json` | Portable, editable board project and embedded references |
| `.kicad_sch` | Standalone KiCad schematic with embedded symbol definitions |
| `.xml` | KiCad XML netlist with component references and pin membership |
| `.svg` | Scalable schematic drawing |

## Examples

- **Sensor interface** opens a four-layer board with 24 components and 31 nets. Hide the outer layers to inspect the two inner planes and their via clearances.
- **LED driver** is a three-component circuit. Follow the supply through the resistor and LED, then inspect its three nets in the schematic.
- **Photo breakout** includes two synthetic board scans and connector footprints. Auto trace each side separately, review the copper and compare the pin connections.
- **Four-layer through link** is a downloadable fabrication fixture in the repository. Import its five files together to reproduce one GND net. [Example files and expected result](examples/gerber/README.md)

## Publish on GitHub Pages

Create a GitHub repository named **TraceMatrix**. In **Settings → Pages → Build and deployment**, select **GitHub Actions** as the publishing source. For a new remote repository, replace `YOUR-ACCOUNT` below with its owner and push the local `main` branch.

```sh
git remote add origin https://github.com/YOUR-ACCOUNT/TraceMatrix.git
git push -u origin main
```

The included workflow tests pull requests. Pushes to `main` also package the site and deploy it. The deployment job reports the published URL, usually `https://YOUR-ACCOUNT.github.io/TraceMatrix/`. All application assets use relative paths. [Pages workflow](.github/workflows/pages.yml) · [GitHub Pages publishing settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Maintain and verify

```sh
npm test
npm run build
```

The build writes a deployable static site to `dist/`. Both commands use Node’s standard library and require no package installation. The test suites cover fabrication parsing, image contour extraction, copper contacts, disconnected islands, clearance holes, project round trips, footprint geometry and exports.

Gerber artwork supplies copper geometry. Schematic reconstruction also requires component identities and pin assignments. Image tracing estimates visible copper, so masked, hidden or reflective traces need inspection. The supported stack has up to four copper layers and full-through vias. The importer documents its handling of polarity, aperture macros, drills and unsupported commands. [Supported import formats](docs/import-formats.md)

Bundled third-party software and font licenses are included with the corresponding files. [Polygon clipping](src/vendor/polygon-clipping.LICENSE.md) · [Geist](assets/fonts/Geist-OFL.txt) · [JetBrains Mono](assets/fonts/Mono-OFL.txt)
