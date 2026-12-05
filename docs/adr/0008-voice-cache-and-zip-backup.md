# Keep cloud voice audio in IndexedDB and back up audio as a zip written by hand

Sentences spoken by the cloud voice are stored in IndexedDB with a size and a last-used time, capped at 100 MB and evicted least-recently-used first, instead of in the Cache API, which cannot be evicted by age. This saves the learner's free Workers AI quota on every replay. A lesson can also fetch all its sentences ahead of time. The cache is regenerable data: it is not tied to a lesson and is left out of backups unless the learner asks for it. ADR 0018 allows selected clips to move between the learner's devices in immutable packages grouped by voice model and speaker, with duplicate clips shared across lessons.

Backups can optionally include lesson recordings and the voice cache as a `.zip`. The zip is read and written by about 150 lines in `src/lib/archive.ts` with no library. Entries are stored uncompressed because the audio is already compressed, and the writer streams blobs so that a 300 MB backup does not sit in the JavaScript heap, which `fflate` or JSZip would require. The reader also accepts deflate entries through `DecompressionStream`. The format is verified against `unzip` and Python `zipfile`. If hand-written zip code proves fragile, it can be replaced by `fflate` behind the same `Archive` interface.

## Consequences

- ADR 0006 said backups never contain audio. A zip with recordings is now possible, off by default. ADR 0018 adds optional private sync to the learner's own Cloudflare account; neither feature publishes or shares the audio.
- Importing a zip is all-or-nothing and checks every entry's CRC-32 before changing anything.
- Imported recordings are attached to the new lesson ids, because importing keeps colliding lessons separate under fresh ids.
