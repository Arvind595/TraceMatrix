# TraceMatrix

TraceMatrix is a browser workbench for reconstructing PCB connectivity. Choose **Photos** to align and trace board images, or choose **Gerber** to import fabrication artwork and plated drills. Both modes use the same editor, connectivity graph, and export tools.

## Run locally

With Node.js 18 or later, start the server from this checkout.

```sh
npm start
```

Open [the local workbench](http://127.0.0.1:4173/). Set `PORT` to use another port. The app also runs on a static HTTP server, including GitHub Pages. Fonts, demos, and geometry libraries are bundled.

Projects autosave in IndexedDB for the current browser and origin. **Export → TraceMatrix project** creates a portable backup with editable copper, reference graphics, and notes. Import that backup to open a separate project. Board files are processed on the device.

## Photos mode

1. Select **Photos → Load photos** and choose one or two PNG, JPEG, or WebP files. Assign front and back, set a known physical width, and mirror the back image into the front view.
2. Choose **Align landmarks**. Mark two holes or fiducials on the front photo, then mark the same two in order on the back photo. Compare the result with the **Back image blend** slider. Select a reference to adjust offset, scale, rotation, mirroring, or opacity manually.
3. Open **Image adjustments** in the left sidebar. Drag the photo against the grid or enter its X and Y position, width, and rotation. Brightness, contrast, saturation, inversion, and opacity update live on the board. Select **Show other photos** to compare sides, then **Apply** to save. Use **Auto trace** to estimate copper from the adjusted photo. **Projects → Photo breakout** opens a bundled example.

## Gerber mode

1. Select **Gerber → Load Gerbers** and choose the extracted copper and plated Excellon files together.
2. Confirm the assignment for each file and the physical two- or four-layer stack. Import the copper as editable geometry, or keep it as reference graphics you can convert later.
3. For a complete example, select **Load sample artwork** from the import dialog. The bundled four-layer set imports as a single GND net. [Supported formats](docs/import-formats.md) · [Example fabrication files](examples/gerber/README.md)

## Annotate and export

Use the drawing rail to add traces, pads, through vias, pours, footprints, and test points. Traces can snap to pads and pins on the active layer. Press Enter or double-click to finish a trace or pour. Select any object to edit its properties or use **Edit pin layout** to position footprint pads. The Measure tool reports the distance between two points in millimeters.

The **Nets** inspector and **Netlist** view show which copper and pins are connected. Select a net to highlight it on the board. The app reports disconnected objects with matching labels and touching copper with conflicting labels. Gerber files describe fabrication geometry, so add component identities and pin assignments before relying on the generated schematic.

Open **Settings** to set grid visibility, snapping, and resistor notation. The schematic preview, SVG, and KiCad export use the same symbols. Resistors use an ANSI zigzag by default, with an IEC rectangle option.

| Export | Contents |
| --- | --- |
| `.tracematrix.json` | Editable project and embedded references |
| `.kicad_sch` | KiCad schematic with embedded symbols and net labels |
| `.xml` | KiCad XML netlist with component references and pin membership |
| `.svg` | Scalable schematic drawing |
| `.csv` | Component references, values, types, and pin counts |

## Verify and build

```sh
npm test
npm run build
```

The build writes the static site to `dist/`. Both commands use Node’s standard library and require no package installation. The included workflow tests pull requests and builds and publishes pushes to `main` when GitHub Pages is configured to publish from GitHub Actions. [Pages workflow](.github/workflows/pages.yml)

Bundled licenses are available for [polygon clipping](src/vendor/polygon-clipping.LICENSE.md), [Geist](assets/fonts/Geist-OFL.txt), [JetBrains Mono](assets/fonts/Mono-OFL.txt), and [Google Material Symbols](assets/fonts/Material-Symbols-LICENSE.txt).
