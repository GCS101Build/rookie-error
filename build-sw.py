# Run after any change: python3 build-sw.py   Lists every file and stamps a new version, so phones pick it up.
import glob, hashlib, json
files = ['./', 'index.html', 'game.js', 'offline.js', 'stage.js', 'coach.js', 'three.js', 'chess.js', 'pieces.json', 'heroes.json', 'puzzles.json', 'manifest.webmanifest',
         'stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm'] + sorted(glob.glob('img/*.webp') + glob.glob('fonts/*') + glob.glob('icons/*'))
stamp = hashlib.sha256()
for f in files[1:]: stamp.update(open(f, 'rb').read())
src = open('sw.template.js').read().replace('__VERSION__', stamp.hexdigest()[:10]).replace('__FILES__', json.dumps(files))
open('sw.js', 'w').write(src); print(len(files), 'files, version', stamp.hexdigest()[:10])
