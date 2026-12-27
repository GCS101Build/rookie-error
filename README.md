# Rookie Error

A 3D chess game that teaches by showing. When you blunder, the board tips into 3D, their piece knocks yours over, and you get to rewind.

Beat six opponents, from the Pawn to the King. Works offline once it has been opened with signal.

## Play on a phone

Open the game's address in Safari, tap Share, then Add to Home Screen. Open it from the new icon and wait for "Ready to play offline".

## Changing it

Edit the files, then run `python3 build-sw.py` before committing. Phones pick up the new version the next time the game is fully closed and reopened with signal.

## Notes

- `game.js` is the screens and the game, `coach.js` the reasons and the opponents' strength, `stage.js` the 3D, `sw.js` is generated.
- Points are pawn 1, knight 3, bishop 3, rook 5, queen 9, counted in one place: `material()` in `coach.js`. The score on screen and the praise both use it.
- `prize()` decides what a capture was worth. "Free" means nothing was given up in the swap and you are not behind on points. Losing the queen and then taking a rook is "Something back".
- One rewind a game. Each opponent beats the one below in about 8 games out of 10, and the King in 9.
- Four sets: `club` (Pawn, Knight), `park` (Bishop, Rook), `marble` (Queen), `royal` (King: green felt with gold inlay, ivory and black pieces with gold). Each has 12 piece pictures and a board in `img/`, colours in `index.html` and materials in `stage.js`. On the felt, the "good move" marks are gold, because green disappears.
- Must not break: square squares, no scrolling or pop-ups during play, UK English, works with no signal.

## Made with

- Stockfish.js 19 (`stockfish-19-*`), GPL v3, unmodified: https://github.com/nmrugg/stockfish.js. Licence in `LICENSE-stockfish.txt`.
- chess.js, BSD 2-Clause: https://github.com/jhlywa/chess.js
- three.js, MIT: https://github.com/mrdoob/three.js
- Fonts: Caprasimo and Figtree, SIL Open Font License
