# TraceMatrix

TraceMatrix is a browser workbench for reconstructing PCB connectivity. Choose **Photos** to align and trace board images, or choose **Gerber** to import fabrication artwork and plated drills. Both modes use the same editor, connectivity graph, and export tools.

## Run locally

With Node.js 18 or later, start the server from this checkout.

```sh
npm start
```

Open [the local workbench](http://127.0.0.1:4173/). Running `npm start` again reports the existing preview URL. If another service owns the default port, TraceMatrix prints the next available localhost URL. Set `PORT` to select a specific port. The app also runs on a static HTTP server, including GitHub Pages. Fonts, demos, and geometry libraries are bundled.

Projects autosave in IndexedDB for the current browser and origin. **Export → TraceMatrix project** creates a portable backup with editable copper, reference graphics, and notes. Import that backup to open a separate project. Board files are processed on the device. **Settings → Reset local web cache** clears TraceMatrix projects and preferences after confirmation. Export any boards you want to keep beforehand.

## Photos mode

1. Select **Photos → Load photos** and choose one or two PNG, JPEG, or WebP files. Assign front and back, set a known physical width, and mirror the back image into the front view.
2. Choose **Align landmarks**. Mark two holes or fiducials on the front photo, then mark the same two in order on the back photo. Compare the result with the **Back image blend** slider. Select a reference to adjust offset, scale, rotation, mirroring, or opacity manually.
3. Open **Image adjustments** in the left sidebar. Drag the photo against the grid or enter its X and Y position, width, and rotation. Brightness, contrast, saturation, inversion, and opacity update live on the board. Select **Show other photos** to compare sides, then **Apply** to save. Use **Auto trace** to estimate copper from the adjusted photo. **Projects → Photo breakout** opens a bundled example.

## Gerber images in Photos mode

1. Under **Photos → Gerber images**, open the nine registered **Example Gerber · Images** layers or select **Load Gerber images**. Map each PNG, JPEG or WebP file to a copper, solder mask, silkscreen, outline or drill layer. Use the layer tabs to inspect the EasyEDA colors.
2. **Edit raster mask** supports Magic select with contiguous or global matching, tolerance, paint and erase brushes, threshold and polarity, and undo/redo. Ctrl-click adds to a selection and Alt-click subtracts. If the files were cropped independently, set each layer’s width, height and X/Y offsets under **Layer registration**.
3. **Analyze images** extracts the copper islands, fits editable trace segments and pads, and estimates holes from the drill layers. A plated drill mark needs copper around the hit on at least two aligned layers to become a through via. Review the estimates and apply them before opening **Netlist**. Reanalysis replaces generated features and keeps manually placed objects.

The bundled image demo uses the vector artwork only to register its independently cropped JPGs. Connectivity comes from the raster masks. A bitmap can depict a plated slot as round, and tight clearances can change with image quality or threshold. Use the vector Gerbers and drill files for exact fabrication geometry.

## Gerber mode

1. Select **Gerber → Load Gerbers** and choose the extracted copper and plated Excellon files together.
2. Confirm the assignment for each file and the physical two- or four-layer copper stack. Import outline, silkscreen, solder mask, paste mask and non-plated drill files alongside the copper. Use the colored tabs below the canvas to select a signal layer or isolate fabrication artwork. The Layers panel controls visibility for the overlay.
3. A fresh session opens **Example Gerber**, a two-layer EasyEDA fabrication set with 65 detected nets. **Explore example** walks through layer visibility, net highlighting and schematic reconstruction. Gerber colors follow the [EasyEDA Standard palette](https://docs.easyeda.com/en/DocumentFormat/3-EasyEDA-PCB-File-Format/index.html). Open the same example from **Projects** or **Load Gerbers → Open Example Gerber** to try reference graphics and convert each layer with **Restore reference copper**. The **Four-layer through link** example in **Projects** imports as a single GND net. [Supported formats](docs/import-formats.md) · [Example fabrication files](examples/gerber/README.md)

## Annotate and export

Use the drawing rail to add traces, pads, through vias, pours, footprints, and test points. **Part** opens the component picker. Choose a footprint or **Create custom symbol** to define a reference prefix and pins with numbers, names, and schematic sides. Custom symbols are reusable within the project and included in its backup. Choose **Place on board**, then click the board to place the part on the active layer. Traces can snap to pads and pins on the active layer. Press Enter or double-click to finish a trace or pour. Select any object to edit its properties or use **Edit pin layout** to position footprint pads. The Measure tool reports the distance between two points in millimeters.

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

The **Part** picker includes all 68 supplied Deskely symbols. Search by part name or filter by category. **Settings → Schematic symbols** selects the ANSI or IEC icon family; component previews use supplied Deskely electrical symbols where a matching asset is available, and the resistor preview follows that setting. Parts use generic PCB pads and pin numbering. Use **Edit pin layout** to match the package and compare the pin assignments against the part’s pinout. The four-terminal transformer keeps its four-terminal schematic drawing with either icon family. [Deskely symbol credit](deskely-electrical-symbols-svg/README.txt)

When the Deskely SVG drawings change, regenerate their connected schematic artwork with `node scripts/compile-deskely.mjs`.

Bundled licenses are available for [polygon clipping](src/vendor/polygon-clipping.LICENSE.md), [Geist](assets/fonts/Geist-OFL.txt), [JetBrains Mono](assets/fonts/Mono-OFL.txt), and [Google Material Symbols](assets/fonts/Material-Symbols-LICENSE.txt).
