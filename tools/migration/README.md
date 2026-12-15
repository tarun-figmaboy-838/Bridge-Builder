# One-off migration scripts (already applied)

Kept as the record of how the two source projects were merged; the game does not need them.

- `make_locales.py` built `locales/locales.json` from a parallel walk of the original and keyed modules (its walk outputs are not kept). Since then the text is edited in `locales/locales.json` directly.
- `vo-rename.mjs` copied every narration clip of both repos to `assets/VO/en/<key>.m4a` / `.ogg`, deduplicated byte-identical clips and wrote `docs/vo-map.json` (the rename record). Run with `SOURCES=/path/to/clones/` (containing `lesson/` and `game/`).
