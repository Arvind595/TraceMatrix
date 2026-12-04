# Importing board artwork

## Copper Gerbers

In Gerber mode, import the copper artwork and its matching drill file together. Select one artwork file per copper layer from a two- or four-layer board. If you import only the outside layers of a four-layer board, choose a four-layer physical stack explicitly. All selected files must share their fabrication origin. TraceMatrix flips the fabrication Y axis into its top view and adds a 2 mm margin around the combined artwork. Board dimensions initially follow these copper and drill extents.

Standard RS-274X coordinates, inch and metric units, circular and rectangular draws, arcs, regions, circular, rectangular, obround and regular polygon flashes, aperture holes, and common aperture macros are supported. Transformed flashes support translation, rotation, mirroring and scaling. Arcs and circular boundaries are approximated by short line segments when polygon geometry is required. Simple circular tracks and untransformed standard pads retain their dimensions as editable objects. The importer preserves X2 object net names when available.

Dark and clear operations are evaluated in file order. A clear area can carve holes in earlier copper or split it into independent islands. Later dark artwork can refill part of a clearance. Polygon edges bound actual copper for connectivity extraction, including thermal relief spokes.

For panelized files with step-repeat or aperture blocks, legacy negative film, moiré macros, or unsupported plot instructions, export flattened positive RS-274X artwork for the individual board. The importer reports unsupported commands and identifies the affected filename. Assign solder mask, silkscreen, paste mask, the board outline, and mechanical artwork to their own fabrication layers. They share the copper coordinate system and can be isolated using the tabs below the PCB. Solder mask images show the openings and start hidden in the overlay. Layer colors follow EasyEDA Standard. Review the proposed assignments when your CAD package uses custom filenames. [EasyEDA layer colors](https://docs.easyeda.com/en/DocumentFormat/3-EasyEDA-PCB-File-Format/index.html)

Artwork can be kept as an aligned tracing template. Converting a Gerber template into editable copper uses its stored vector shapes.

## Through-hole drill files

Select Excellon files containing circular plated through holes. Decimal inch or metric coordinates provide the clearest interchange. Fixed-point files need their digit format and zero convention in the header. For Excellon, LZ retains leading zeros and TZ retains trailing zeros. KiCad's decimal Excellon export and separate plated and non-plated drill files work well. [KiCad drill export guide](https://docs.kicad.org/9.0/en/getting_started_in_kicad/getting_started_in_kicad.html)

The drill diameter models the conducting barrel's contact boundary. Surrounding flashed copper on each layer supplies its annular land. A drill file without plating or span metadata must be assigned to through drills only when its provenance establishes that its hits are plated and full-span. Recognized blind and buried drill files are excluded. Round non-plated holes from a separate Excellon file are displayed on the **Non-plated Drills** layer and excluded from connectivity. Identified non-plated tools in plated drill files and unsupported slots are skipped with a message.

## Board photographs and scans

In Photos mode, choose PNG, JPEG or WebP images for the front and back. Set their physical width from a known board dimension and mirror a back photograph into the top viewing orientation. Use **Align landmarks** to mark two corresponding holes or fiducials on each photo in the same order. The tool calculates the scale, rotation and offset of the back image. Use **Back image blend** to check alignment, or select a reference to adjust its transform manually. Tracing follows the saved width, height, offset, rotation about the image center and horizontal mirroring.

Image estimation thresholds pixel luminance and extracts connected copper-colored regions. The inverse threshold selects bright copper. Transparent pixels stay empty, small isolated specks are filtered, and enclosed clearances remain holes. The longest image edge is reduced to 1,600 pixels for estimation. Image quality, reflections, solder mask and covered tracks can change the result. Check estimated islands visually, delete unwanted regions and add any missing connections or through vias.

The bundled polygon clipping code is version 0.15.7 under the MIT license. Its upstream wrapper is adapted for browser ES module loading. [Source and license](../src/vendor/polygon-clipping.LICENSE.md) The copper geometry and polarity conventions follow the published Gerber specification. [Ucamco format downloads](https://www.ucamco.com/en/guest/downloads/gerber-format)
