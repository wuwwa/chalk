# How Chalk works

Protect four things: the low sunlight, the slightly messy board, the sound, and chalk coming off as it hits.

## Where things are

- `src/main.ts`, `src/classroom.ts`: the page, its buttons, and the frame loop.
- `src/speaker.ts`, `src/haptics.ts`: audio output and phone vibration.
- `src/keeper.ts`: keeps the board between visits, in the browser's own storage. `src/turn-taking.ts` gives it to one tab.
- `src/notes.ts`, `src/chalk/slates.ts`, `print.ts`: kept boards, the slates they become, and the small drawing on each.
  `src/storage.ts` holds both.
- `src/offline.ts`, `src/offline.worker.ts`: the page opens without a connection after the first visit.
- `src/chalk/view.ts`: the camera, and how far the board is pulled. `src/chalk/history.ts`: undo.
- `src/letter.ts`, `src/reading.ts`: a board packed into a link, and the hand that writes it out again.
- `src/chalk/chalk.ts`: the hand. Which tool is held, and what each stroke does to the board, dust, sound and view.
- `src/chalk/board.ts`, `board-shaders.ts`: the board's surface, kept as textures and painted patch by patch.
- `src/chalk/stage.ts`, `scene-shaders.ts`, `room-*.ts`: everything seen.
- `src/chalk/voice.ts` decides what should be heard; `board-voice.ts` makes it, inside `voice.worklet.ts`.
- `src/chalk/lesson.ts`, `glyphs.ts`: the old lesson, written once at opening and then wiped down to ghosts.

## Rules

- Units: one unit is about 15 cm. The board's window is 22 by 8, x from -11 to 11.
- It is a roller board: the surface is an 18 unit loop with two joints, pulled up and down behind a fixed frame and ledge.
  Strokes are stored on the loop, so a place in the room is the loop place minus `view.roll`. Painting splits at the seam.
- Under a finger the chalk strikes just above it, so the tip stays visible. A mouse or pen writes exactly where it points.
- A pen in use makes the page ignore a resting palm for 8 seconds, and takes back a mark the palm had begun. The pen's
  eraser end is the eraser, and so is a mouse's right button; the chalk comes back on release.
- The chosen tool stays in the hand until another is picked. It follows a mouse or pen over the board and rests after 3 still
  seconds.
- Hidden replays (undo, taking a note down, a wipe's end) use spare tools, so the ones on show never jump.
- Nothing sits on the board. The buttons are plain words on the wall under the ledge, and a drag that starts on one pulls
  the board, like the rest of that wall. Sound is struck through when it is off.
- A chalk line stops where the hand leaves the board and a new one starts where it comes back. It never slides along the
  ledge or the edge. The eraser still rubs right up to the edge.
- The board never moves under a line being written: the tail of a wheel or trackpad flick is dropped once chalk touches,
  and resting near the side does not creep the view along.
- A fast stroke pushed away from the hand goes faint in beats. It never breaks into dashes.
- The chalk is held, not pinned: it trails the way it moves, swings back when it stops, turns with the arm from one side
  of the view to the other, and lies flatter near the ledge instead of passing through it.
- A thumb parked at the edge of a phone is not a finger.
- Tapping the eraser's place while holding it puts it back, and the last chalk returns to the hand.
- The grain belongs to the board, so going over a line fills it in.
- Rubbing a small spot uses the eraser's corner, so one letter can go; a wider rub lays the whole felt down.
- Writing always wins: near the ledge only a press on a tool takes it, and the joint never grabs.
- Zoomed in, the ledge shrinks to a strip and the hand gets lighter, so small writing has room and stays open.
- Zoomed out to the room, the chalk in hand lies on the ledge.
- The camera moves sideways only when a stroke heads that way, never because a line begins at the margin. Pulling the board
  up after the view drifted returns it to the start of the line, so lines on a phone stay under one another.
- The page claims touches (`touchstart`), or phones hold back the first 15 pixels and small loops vanish.
- The eraser smears and leaves ghosts. A clean wipe loses the look.
- Low amber sun, cool shade. Full chalk is lit three times brighter than the shade around it (`powderLit` in
  `scene-shaders.ts`), so writing stays white out of the sun; thin old chalk is not, so the ghosts stay quiet.
- One sun lights everything. The window shape is worked out per point, so dust lights up as it crosses the beam.
- Pressure is one value from 0 to 1, taken from speed, stillness, pounding, contact size and pen force. It drives width,
  density, crumbs, wear, sound and vibration together. At 0.9 a landing is a boom and the stick snaps.
- Pounding is quick taps on one spot, from the fourth tap. A looser rule set the boom off while writing dots and `=`.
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

Drawing resolution starts at up to twice the screen's points and eases down after a run of slow frames.
It tries two steps before
deciding resolution is not the cause, and tries sharper again after longer and longer calm spells. Touch devices use
smaller textures. Dust clouds are drawn at half size and laid over the scene, since they are most of the cost of a dusty
frame. Shaders and the audio are readied while the board opens, so the first stroke and first Keep do not hitch. After 6 idle seconds the room is drawn at 30 frames a second, and a hidden page rests.
With reduced motion nothing sways, wipes and slates are instant, and an idle room is not drawn at all.

## Never lose writing

- Strokes are saved first, about once a second and whenever the page hides. The painted tiles follow, and a board whose
  tiles are missing or out of date is rebuilt from its strokes.
- One tab owns the board. A newer tab takes it, and the older one reloads when it is looked at again.
- If the browser drops the graphics context, the writing is saved and the page reloads once.
- If saving fails the page says so and keeps trying. With site data blocked the board still writes, and never reloads itself.

## Pages to color

- Color opens a drawing on a board of its own (`src/chalk/pages.ts`), at `#balloon`, `#fish`, `#owl` or `#house`. The writing
  board is untouched, and every page keeps its own coloring in its own database. Color goes back to the last page.
- The drawing is real smooth chalk, laid once at opening, lifted into its own texture (`outline` in `board.ts`) and shown over
  the coloring. Nothing the hand does reaches it, so it stays crisp under color, the eraser and Wipe.
- The smooth white stick becomes a green one there. Orange and purple come from layering.
- The view holds still while coloring, since a hand filling the edge of a shape is not a line heading that way.
- Everything needed for a page fits 5.2 by 7 units, the shape of an upright phone. What lies further out is a bonus for wide
  windows and is cut off elsewhere.
- No Keep or Share there: a slate or a link carries strokes, not the drawing under them. Picture carries both.

## Links

- A link holds the strokes themselves, after the `#`, so nothing is uploaded and no server sees it.
- Strokes are kept as places, pressure and timing, thinned to about 2 mm. Playback feeds them to the same hand that a
  finger uses, so the sound, dust and booms are real, not a recording.
- Playback needs a tap first, because browsers stay silent until then. Another tap hurries it along.
- A letter opens on its own board. The reader's own board is not touched.
- What the reader adds is kept in the page's own address, so a reload or Back still has it. They are handed a chalk, never the
  eraser the writer happened to finish with.
- Long boards play faster to stay near 40 seconds. The whole room runs several steps a frame, so every landing still counts.
- Keep during playback finishes the letter at once and keeps it.

## Wipe and Keep

- Wipe is the real eraser swept by the same hand, pressed 1.7 times harder. It leaves a faint ghost on purpose.
- After a wipe the strokes are forgotten, so erased writing never travels in a link or a note. Undo
  brings the wiped board back until something new is kept or wiped. On a taken-down note or a letter, Undo stops at the
  writing it arrived with.
- Undo takes back one stroke. The tiles a stroke touches are copied first, so recent steps are exact and instant; older ones
  rebuild the board from its strokes.
- Undone strokes can be redone until something new is written, wiped, kept or taken down.
- A note is its strokes. The drawing on its slate is made from them, without dust or ghosts, so it reads from across the
  room; a tall note shows its first lines and is cut between lines. Taking it down replays the strokes unseen and silent.
- Taking a slate down keeps whatever was on the board first. Wiping a taken-down note removes it, with the same Undo.
- A stroke begun during a wipe is held and drawn when the wipe ends. The board cannot be pulled while it is being wiped.
- Save makes a picture of all the writing, joined into one tall board with a single ledge when it is
  taller than the window, split between lines, without tools or dust in the way.
- The wall holds `slotCount` slates. With a full wall, Keep shows the wall and stays
  there, and taking one down swaps it with the board.
- During the look at the wall after Keep, a stroke anywhere means the next note: the view hurries home and the stroke is
  laid when it arrives, never lost. Only a tap on a slate opens it. Buttons wait for held strokes too.
- Keep or Wipe pressed while strokes are held takes only what was drawn before the press; anything after goes on the new
  board (`turnPage` in `chalk.ts`). Keep queues strokes, it never switches input off.
- Keep leaves the chosen chalk in the hand, and once the board has been wiped the old sums do not come back.
- When the opening board changes, raise `look` in `board.ts`: saved boards are then rebuilt from their strokes.
