# Showroom home screen

Date: 2026-12-07. Follows [[2026-12-07-garage-showroom-design]].

## Intent

The user asked: "Replace the main starting screen with this garage, combine it." The game now opens straight into the showroom. There is no separate landing page and no "Garage" button: the showroom is the main menu, as in the racing games that inspired it (inspired, not copied: no names, art, layouts or sounds taken from them).

## Goals

- One screen. Everything the landing screen did is reachable from the showroom.
- Drive is the first thing focused and one key press or tap away.
- The cab is the hero on first paint, in the room, with the menus around it.
- Keyboard alone, mouse alone and touch all reach everything.

## Non-goals

- No new shop items, prices, server routes or wire formats.
- No new 3D models. The room stays as built in code.
- No change to the play, school, party, results or auth flows after the menu hands over.

## Anti-goals

- A first-time visitor must not have to learn the menu to start a shift.
- The home menu must not hide the name field, account, privacy link or advertisement slot that platforms require.

## Approaches

1. **Home level on top of the showroom (picked).** The showroom screen becomes the page. The menu gains a top level, "home", above the existing categories. The landing form is taken apart and its pieces move into home entries.
2. Keep the landing page and open the showroom automatically. Rejected: two screens remain, which is what the user asked to remove.
3. Put the landing form inside the showroom as a side panel. Rejected: it keeps the web-form feel next to a console-style menu and does not fit a phone.

## Design

### Levels

`home` → `rail` (customise categories) → `strip` (items). Back (Escape, B button on screen) goes up one level. Back at `home` does nothing.

### Home entries, in order

| Entry             | What it does                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Drive             | Starts a shift. Label follows the cab picker: "Drive", or the stand-in label when a locked cab is shown. In a party invite it reads "Join party".                                                                                                                                                                                                       |
| Play with friends | Creates a party. Hidden in a party invite or when the callback is absent.                                                                                                                                                                                                                                                                               |
| Driving School    | Opens the school. Hidden in a party invite or when the callback is absent.                                                                                                                                                                                                                                                                              |
| Cabs              | Opens the cab strip: ten tiles, locked ones show the price. The card shows name, tagline, the three stat bars and one action: Drive this (owned, selects it), Buy (enough coins), or the "need N more" text. For the black cab, two chips choose the body: Hackney livery, London black cab. Moving along the strip shows that cab in the room at once. |
| Customise         | Enters the existing rail: Tuning, Paint, Decals, Body kit, Extras. Works on the cab the player drives, not a locked one being looked at.                                                                                                                                                                                                                |
| Persona           | Opens the existing persona editor dialog.                                                                                                                                                                                                                                                                                                               |
| Challenges        | Existing panel.                                                                                                                                                                                                                                                                                                                                         |
| Passport          | Existing panel.                                                                                                                                                                                                                                                                                                                                         |
| Leaderboard       | The existing leaderboard panel, shown the way Challenges is. Hidden in a party invite.                                                                                                                                                                                                                                                                  |

### Always on screen

- Top left: the Taxiworld logo and tagline (smaller than today), the city card (party card in an invite).
- Top right: coin balance, then the account area exactly as today for each platform case (Log in / Register, "Signed in as", Log out, platform login).
- Home level only, right-hand card: cab name and tagline, stat bars, the persona badge, and the name field with the dice button for guests on platforms with own accounts ("Driving as …" otherwise). Name validation and its error text are unchanged; a failed validation on Drive focuses the field.
- Bottom edge: privacy button, and the notice or error line (`role="alert"`).
- The advertisement slot keeps its `garage-banner` id and size. On home it sits bottom right above the footer; it is hidden while a strip or panel is open; when the platform reports no banner it is removed.

### Behaviour kept from the landing screen

- `renderLandingScreen(options, callbacks)` keeps its signature, so `main.ts` does not change shape. `focus()` focuses Drive (the name field has its own tab stop).
- Leaving a locked cab shown and pressing Drive drives the owned cab (`pickerView().driving`), as today.
- `settledCar`, `PersonaSync`, loadout saving, `enterPlayMode`, busy state on the action buttons, and error text on a failed action are unchanged.
- Without WebGL the menus still work; the stage shows "3D preview needs WebGL."
- The room, camera, shots, safe-area framing, try-on, buy stamp, balance count-down and reduced-motion rules are unchanged.

### Sound

The audio engine cannot start before a user gesture. It starts on the first key press, click or tap on the screen, once, and is closed when the screen is disposed. It follows the player's mute.

### Phone

Portrait: home entries are a bottom sheet list with Drive as a full-width button on top; the home card collapses to one line (name, coins) above it. Landscape: entries in the left rail, card on the right, as on desktop but smaller. Targets are at least 44 px.

### Removed

The landing page layout (`garage-screen`, `garage-main`, `garage-picks`, `picks-scroll`, `choices` radio groups, the "Garage" entry button, the `<dialog>` wrapper of the showroom) and every style used only by it.

## Left to the builder

Exact spacing, which home entries get a glyph, how the home card collapses on small screens, and how the cab strip reuses the existing strip and card code.

## Calls made without asking

- Home is a third menu level rather than a separate page.
- Persona stays a dialog; it was not rebuilt as a showroom category.
- Leaderboard becomes a panel entry instead of always being visible.
