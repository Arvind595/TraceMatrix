# Four-layer through link

An original TraceMatrix example with a rotated, round-cornered surface pad, a through-hole pad, and a through via. The top track joins them. Flash lands on both inner layers and the bottom layer provide contact with the plated barrels.

1. Open **Import files** and select the five fabrication files in this folder together.
2. Confirm the top, inner 1, inner 2, bottom and through-drill assignments.
3. Choose **Editable tracks, pads and pours** and import.
4. Inspect the netlist. The twelve copper and drill objects form **one GND net**. The rotated macro pad appears as an editable polygon. Place footprints to assign schematic component pins.

To try tracing over the artwork, repeat the import and choose **Reference graphics for manual tracing**.

The fabrication files were generated with KiCad 7.0.11 from the [original board source](source/through-link.kicad_pcb). The design uses a 0.3 mm plated via drill and a 0.8 mm plated component drill.
