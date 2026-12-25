# Ri Maps design

**Product.** Tells people who are about to walk or drive how many songs away a place is, and plays them.
**Character.** Serious, calm, exact.
**World.** A navigation app's map and a record's track list.
**Moments.** The map itself, the song count, and your music as covers.
**Signature.** Every place says how many songs away it is, in brass.

## Colour

Graphite and ink, with one brass accent. No green anywhere in the app, its icon or its widgets.

| Use | Light | Dark |
| --- | --- | --- |
| Background | `#ffffff` | `#16181c` |
| Text | `#14161a` | `#f2f1ee` |
| Main button | ink `#16181d` | bone `#f1eee7` |
| Accent | `#84601f` | `#d6b36a` |
| Route | one colour per song, from a set of five (`src/colour.ts`). Over 24 songs, 24 stretches share the colours, and the songs around the one playing keep their own | same |
| Road behind you | `#9aa1ad` | same |

Hyper road trip swaps the main button to rust `#8c3f1d`.

## Type and shape

- Geist (bundled), weights 400 to 600, compact sizes and small corner radii. Only the song count is large.
- Surfaces are separated by tone and hairlines. No outlines, road-sign frames or tilted squares.
- Spotify covers are shown as they are, with the source named.

## Screens

- **Home.** The map fills the top: OpenFreeMap's Bright style, recoloured for day and night (`src/atlas.ts`). Below it a
  sheet with search, the starting place, nearby chips, your music and your places. Pull the sheet down for the map, leaving the search and the chips.
  The chips swipe under a finger; anywhere else they wrap, so all of them show.
- **Trip.** From and Destination on the map. Below: the song count with time and arrival, the ways there with the covers
  each one takes, the music, one play button. Each song's cover sits by its own stretch of road.
- **The trip's sheet.** Pull it down for the map, leaving the count and the button. Pull it up for everything, and once more for all the songs. A trip across the world opens with it down.
- **Covers.** A song shows its own cover, never the playlist's. Without one it shows its number in its own colour.
- **Stops.** Rows between From and Destination, each with a brass number, the time there and a cross. The same number marks it on the map. While stopped, one card says so, with Drive on.
- **Points.** Holding the map drops a brass pin and brings up a card: go, start, add as a stop, share. The card pulls away like any sheet.
- **At sea.** The lane is dashed like a ferry line, a small ship with a wake takes the car's place, and speed is in knots.
- **What if.** Where no road exists the line is dashed, and the note says how much of the way that is.
- **Travelling.** The map fills the screen. On top, the next turn and where it falls in the music, turning the song's colour
  when it is time. Below, the song with its controls and the turn marked on its bar, then time left and End.
- **Playing in the page.** On the website, YouTube's and SoundCloud's own players sit above the song, in full view and never covered.
- **Dynamic Island.** The next turn on the left once it is near, the songs to go in brass on the right. Opened: the turn and its road, the song with its colour, the arrival time and the road.
- **Arrived.** The song may play to its end, with its time left.
- **Music map.** Streets in the colours of the songs that played there. Stored on the device only.

## Motion and size

- **Sheets** go exactly with the finger, carry on at the speed they were let go, and slow into place without bouncing (`src/pull.ts`).
  What stays on a sheet slides to its new spot, what is new fades in. A sheet can be caught halfway. The map keeps still underneath.
- **Dialogs** come up from the bottom and leave the same way, and the dark behind them fades with the pull.
- **Phones** are compact: 45px boxes, 30px chips with room for a finger around them. The next turn and the controls used while driving keep their size.

## Icon

A map pin that is the head of a music note, solid brass on graphite.
