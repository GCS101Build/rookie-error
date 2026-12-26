# Rookie Error

A 3D chess game that teaches by showing. When you blunder, the board tips into 3D, their piece knocks yours over, and you get to rewind.

Beat six opponents, from the Pawn to the King. Works offline once it has been opened with signal.

## Play on a phone

Open the game's address in Safari, tap Share, then Add to Home Screen. Open it from the new icon and wait for "Ready to play offline".

## Changing it

Edit the files, then run `python3 build-sw.py` before committing. Phones pick up the new version the next time the game is fully closed and reopened with signal.

## Made with

- Stockfish.js 19 (`stockfish-19-*`), GPL v3, unmodified: https://github.com/nmrugg/stockfish.js. Licence in `LICENSE-stockfish.txt`.
- chess.js, BSD 2-Clause: https://github.com/jhlywa/chess.js
- three.js, MIT: https://github.com/mrdoob/three.js
- Fonts: Caprasimo and Figtree, SIL Open Font License
