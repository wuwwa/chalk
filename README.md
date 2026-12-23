# Chalk

A sunlit blackboard to write on, in the browser.

![A sunlit blackboard with a line of chalk loops](public/share.jpg)

Slow lines are dense, fast ones show the grain of the board. Pound one spot and the stick snaps. The eraser smears before
it cleans. Step back and the board is on the wall of a classroom.

It is a roller board: pull it up for more room, and it comes round again.

Wipe the board when you are done, or keep it: it goes up on the classroom wall as a small slate. Step back and tap a slate to
take it down again.

Your board is still there when you come back. Share it as a link and it writes itself out again on the other screen, stroke by
stroke, with the sound.

Everything is drawn in WebGL 2 and every sound is made live in an audio worklet. There are no image or sound files in the
scene and no runtime dependencies.

## Controls

| | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Draw | Drag | Drag | Arrows, hold Space |
| Change tool | Tap the ledge | Click the ledge | 1 to 6 |
| Pull the board | Two fingers, or drag below the ledge | Wheel, or drag below the ledge | Page Up and Page Down |
| Travel | Two fingers | Trackpad scroll, or Shift and wheel | Arrows past the edge |
| Undo | Button | Button | Command or Control Z |
| Take a note down | Tap its slate | Click its slate | |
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
