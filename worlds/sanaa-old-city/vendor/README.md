# Vendor

- `three.module.js` — three.js **r170** (`three@0.170.0`), ES module build (`build/three.module.min.js`).
- `BufferGeometryUtils.js` — three.js r170 example utility (`examples/jsm/utils/BufferGeometryUtils.js`).

Both are MIT licensed: see `three.LICENSE.txt`.

They are vendored so the world runs from a plain static server with no
`npm install` and no network. `index.html` maps the bare specifier `three`
to `./three.module.js` with an import map.
