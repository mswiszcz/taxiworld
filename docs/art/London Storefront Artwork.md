# London Storefront Artwork

The London shops use nine ImageGen packs. Each pack provides four full ground-floor elevations in a 2 × 2 grid. The order below is top left, top right, bottom left, bottom right.

| Pack                  | Businesses                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------- |
| `london-shopfronts`   | Bun & Butter bakery, Fox & Folio bookshop, Petal Post florist, Thread & Co tailor                    |
| `london-shopfronts-2` | Kettle & Bean café, Roundabout Records, Spoke Works bicycle shop, Market Mile greengrocer            |
| `london-shopfronts-3` | Tide & Timber model shop, Steam Street dumpling shop, Tick & Tock watch shop, Paper Parade stationer |
| `london-shopfronts-4` | Orbit Optics, Wren & Wire electrical repair, Parkside Grocer, The Button Box haberdashery            |
| `london-shopfronts-5` | Gilt Frame picture framer, Basil & Salt larder, Cloud Nine ice cream, Hush Music instrument repair   |
| `london-shopfronts-6` | Ink & Oak print studio, Moss & Mortar plant shop, Sunnyside Deli, Brass Lantern lighting shop        |
| `london-shopfronts-7` | Map & Compass map shop, Night Owl newsagent, Sunday Best vintage clothing, Lime House juice bar      |
| `london-shopfronts-8` | Odd Bean chocolatier, Dovetail carpentry, Frame by Frame photo shop, Peach Tree tea house            |
| `london-shopfronts-9` | Bloomfield florist, Relay Sports, Lark & Loaf bakery, Soft Fold laundrette                           |

## Artwork brief

Generate a square, orthographic texture sheet of four fictional independent London shops in equal quadrants. Frame each shop from the ground to the fascia and align it to the cell with no gutter. Use bold, readable hand-painted names and an illustrated emblem on the sign, distinct painted joinery and displays that communicate each trade. Use restrained daylit colour, stylised game texture detail, and a different palette, lettering treatment, and window composition for each shop. Keep the camera square to the wall and exclude pavement, surrounding buildings, people, and hard cast shadows. Use the names and businesses above for each pack.

## Sources and runtime

PNG masters live in `tools/art/source/`. The game loads the nine 384 × 384 WebP packs from `client/public/textures/facade/`. It assembles a single texture with four columns and nine rows and normalises each fascia height so each board can reuse the matching top portion. Desktop and phone use 192 px per shop. Low uses 128 px per shop. The 36 shops share the existing building material and building chunks.

The city build assigns each business once per side of a street. Named road ways share one street identity. Unnamed ways also share a street identity at unambiguous continuations, including bends and changes in road class. At a junction, alignment and road class determine the continuation. Streets with strong changes in direction share a single pool so the same business cannot reappear around the bend. The candidates are ordered by a stable hash of their position and identities are drawn without replacement. Long streets use residential bays where the catalogue is exhausted. Reloading the city preserves the layout across graphics profiles.

Each shop uses one of three framing profiles with different recess depth, trim widths, fascia thickness, bevels and optional solid or striped canvas awnings. Shops and canopies are kept clear of nearby buildings.

The catalogue provides variety on ordinary retail streets. For the limited set of hero corners, see [[London 3D Art Brief]] for recessed glazing, entrances and projecting blade signs.
