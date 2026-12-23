# How Chalk works

Protect four things: the low sunlight, the slightly messy board, the sound, and chalk coming off as it hits.

## Where things are

- `src/main.ts`, `src/classroom.ts`: the page, its buttons, and the frame loop.
- `src/speaker.ts`, `src/haptics.ts`: audio output and phone vibration.
- `src/keeper.ts`: keeps the board between visits, in the browser's own storage. Only the tiles that changed are saved.
- `src/notes.ts`, `src/chalk/slates.ts`: kept boards, and the slates they become on the wall. `src/storage.ts` holds both.
- `src/letter.ts`, `src/reading.ts`: a board packed into a link, and the hand that writes it out again.
- `src/chalk/chalk.ts`: the hand. Which tool is held, and what each stroke does to the board, dust, sound and view.
- `src/chalk/board.ts`, `board-shaders.ts`: the board's surface, kept as textures and painted patch by patch.
- `src/chalk/stage.ts`, `scene-shaders.ts`, `room-*.ts`: everything seen.
- `src/chalk/voice.ts` decides what should be heard; `board-voice.ts` makes it, inside `voice.worklet.ts`.
- `src/chalk/lesson.ts`, `glyphs.ts`: the old lesson, written once at opening and then wiped down to ghosts.

## Rules

- Units: one unit is about 15 cm. The board is 22 by 8, x from -11 to 11.
- The chalk strikes just above the finger, so the tip and its crumbs stay visible.
- The chosen tool stays in the hand until another is picked.
- The grain belongs to the board, so going over a line fills it in.
- The eraser smears and leaves ghosts. A clean wipe loses the look.
- One sun lights everything. The window shape is worked out per point, so dust lights up as it crosses the beam.
- Pressure is one value from 0 to 1, taken from speed, stillness, pounding, contact size and pen force. It drives width,
  density, crumbs, wear, sound and vibration together. At 0.9 a landing is a boom and the stick snaps.
- Laying the stick on its side takes four tight reversals. A looser rule turned a written "w" into a smudge.
- The fifth stick is the smooth, coated kind mathematicians like: solid creamy line, almost no dust, does not snap.
- The board opens dirty but free to write on: ghosts, smears and haze, no bold sums.
- Labels only. No explainer text on the page.

## Sound

- The stick and the board ring only when something hits them. A drag is many irregular slips and grains, never looped noise.
- A still finger is silent once it stops leaning in. There is no background sound.
- Stick tones die within 6 ms. Steady tones between 2 and 4 kHz are what make chalk unpleasant to hear:
  https://muwidb.univie.ac.at/nastynoises/chalkboard_squeaking_reuter_oehler_FAQ.pdf
- A new stick rings near 2 kHz, and a shorter one higher: https://www.mit.edu/~azlokapa/questions/chalk.html

## Speed

Drawing resolution starts at up to twice the screen's points and steps down by itself after a run of slow frames.
Touch devices use smaller textures.

## Links

- A link holds the strokes themselves, after the `#`, so nothing is uploaded and no server sees it.
- Strokes are kept as places, pressure and timing, thinned to about 2 mm. Playback feeds them to the same hand that a
  finger uses, so the sound, dust and booms are real, not a recording.
- Playback needs a tap first, because browsers stay silent until then. Another tap hurries it along.
- A letter opens on its own board. The reader's own board is not touched.
- Long boards play faster, up to four times, to stay near 40 seconds.

## Wipe and Keep

- Wipe is the real eraser swept by the same hand, pressed 1.7 times harder. It leaves a faint ghost on purpose.
- After a wipe the strokes are forgotten, so erased writing never travels in a link or a note. Undo lasts 8 seconds, or
  until the next stroke, and rebuilds the board from its strokes.
- A note is its strokes and a small print of the written part. Taking it down replays the strokes unseen and silent.
- Taking a slate down keeps whatever was on the board first. Wiping a taken-down note removes it, with the same Undo.
- The wall holds 16.
- When the opening board changes, raise `look` in `board.ts`: saved boards are then rebuilt from their strokes.
