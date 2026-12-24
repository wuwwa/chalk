# Chalk

A sunlit blackboard to write on, in the browser.

![A sunlit blackboard with a line of chalk loops](public/share.jpg)

Slow lines are dense, fast ones show the grain of the board. Pound one spot and the stick snaps. The eraser smears before
it cleans. The ledge is full of chalk: plain sticks to write with, soft fat ones to fill with, thin hard ones for fine lines, and
smooth white. Step back and the board is on the wall of a classroom.

It is a roller board: pull it up for more room, and it comes round again.

Wipe the board when you are done, or keep it: it goes up on the classroom wall as a small slate. Step back and tap a slate to
take it down again. The wall holds 14; when it is full, a tap swaps a slate with the board. A pen's eraser end erases.

Your board is still there when you come back. Share it as a link and it writes itself out again on the other screen, stroke by
stroke, with the sound.

Coloring opens a chalk drawing to fill in: a pig in a balloon, an owl with a wide-awake owlet, a giraffe in a small house and
more. The outline stays put however much you color, rub out or wipe. Next hangs it on the classroom wall and brings down another,
and each one keeps your coloring until you come back.

Everything is drawn in WebGL 2 and every sound is made live in an audio worklet. There are no image or sound files in the
scene and no runtime dependencies.

## Controls

| | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Draw | Drag | Drag | Arrows, hold Space |
| Change tool | Tap it on the ledge | Click it on the ledge | 1 to 9, E or 0 for the eraser and back |
| Look along the ledge | Swipe along it | Trackpad scroll, or Shift and wheel | |
| Pull the board | Two fingers, or drag below the ledge | Wheel, middle button, Space and drag, or drag below the ledge | Page Up and Page Down |
| Travel | Two fingers | Trackpad scroll, or Shift and wheel | Arrows past the edge |
| Undo | Two-finger tap, or button, hold for more | Button, hold for more | Command or Control Z |
| Redo | Three-finger tap | | Shift and Command or Control Z |
| Rub out | Eraser | Right button | E or 0 |
| Copy or save a picture | Picture | Picture | Command or Control C, S |
| Take a note down | Tap its slate | Click its slate | Tab to the note, Enter |
| Color a drawing | Coloring, then Next | Coloring, then Next | Tab to Coloring, Enter |
| Go to a drawing | Room, then tap its slate | Room, then click its slate | Tab to the drawing, Enter |
| Keep the board | Keep | Keep | Tab to Keep, Enter |
| See the room | Room, then Back | Room, then Back | Tab to Room, Enter; Escape comes back |
| Zoom | Pinch | Control and wheel, or pinch on a trackpad | + and - |

## Run it

```bash
npm install
npm run dev
```

`npm run build` type checks and writes the site to `dist/`. Set `CHALK_URL` to the site's address so shared links show their
picture. Serve `sw.js` without long caching.

How it works and why is in [docs/DESIGN.md](docs/DESIGN.md).

## License

All rights reserved. See [LICENSE](LICENSE).
