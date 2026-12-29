# Assets Provenance — `misc/spotlight-shadows`

- **`grassy_cobblestone_{diff,nor_gl,rough,ao}_1k.jpg`**
  - **Creator:** Charlotte Baglioni, Dario Barresi (Poly Haven)
  - **Source:** https://polyhaven.com/a/grassy_cobblestone (vendored from `pmndrs/examples/examples/spotlight-shadows`, commit `8cbb7f6d`)
  - **License:** CC0 1.0 Universal (https://creativecommons.org/publicdomain/zero/1.0/)
  - **Modifications:** Downscaled from `2048x2048` to `1024x1024` JPEG (`quality=85`) via macOS `sips` to keep repository binary footprint lean.

- **Canopy gobo shadow mask:** Generated procedurally on an offscreen 2D canvas (`apps/examples/src/app/misc/spotlight-shadows/gobo-texture.ts`, MIT, 0 B external assets). Upstream `leaves.jpg` is intentionally excluded.
