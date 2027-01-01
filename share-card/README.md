# Waveform share card

This card shows the local `<audio-progress>` component at 40% playback:
3.2 seconds into an eight-second recording. Only the waveform is visible.
The capture seeks the real audio element; it doesn't mock playback state or
draw a replacement waveform.

The hidden audio player and fixed canvas are capture-only presentation, not an
interactive player example. Production demos keep the player's controls
available. Use the alt text below when publishing the image. When the exact
position matters, include the visible caption "Audio playback at 40%" alongside
the image rather than relying on its colors alone.

The shared `capture-core.mjs` and `theme.css` are exact starter copies.
The composition, fixture preparation, and real playback assertions stay in
`capture.mjs` and the local HTML/CSS. From the workspace root,
`npm run share-card:scaffold -- audio-progress --check` compares those two shared
files without overwriting authored content or regenerating images.
Managed updates use `npm run resources:sync -- audio-progress --category share-card`
from the workspace root, with `--dry-run` first and `--browser` when applying.
The generated `shared-source.json` pins the starter baseline for only the
runner and theme. Don't edit its hashes or use it to bypass a drift refusal;
the authored example, capture setup, fixture, and images remain local.

## Regenerate

Install the component's locked development dependencies and Playwright Chromium.
The card has no text, so it doesn't depend on a font.

From the workspace root, check existing previews before starting one:

```sh
npm run servers:status -- audio-progress
npm run servers:start -- audio-progress --port 4330
```

Use the URL returned by the manager. From the `audio-progress` repository root:

```sh
node share-card/capture.mjs http://127.0.0.1:4330
```

The server must serve this repository as its root. The capture doesn't depend on
the private wrapper; another local HTTP server bound to `127.0.0.1` works, too.

That one command prepares `track.wav`, captures the page, exports all three
images, and checks their dimensions, opacity, and final byte count. It rejects
external requests, failed requests, HTTP errors, page exceptions, console
errors, incomplete waveform rendering, and an incorrect playback position.
It prints the Chromium version and output sizes.

Use direct local URLs: the runner refuses all HTTP redirects and external
HTTP or WebSocket connections. Navigation, font readiness, and visible-image
decoding each have a 10-second deadline. Hidden and off-canvas images aren't
decoded. The pointer starts in a margin before `setup`, which may move it to
preserve an intentional hover state through capture.

Upstream HTTP fetches have their own 10-second timeout. Resizing runs in a
separate blank page, preserving the composition's Content Security Policy.
Once exports are installed, staging-cleanup failures produce a warning with
the staging path; they don't turn the completed export into a failed capture.

Dedicated and shared workers aren't supported during capture. An additional
`worker-src 'none'` policy blocks their creation without replacing authored CSP.
Service workers are also disabled. Production component behavior isn't changed.

The fixture comes from the repository's synthetic melody,
`examples/media/sample.wav`. The capture normalizes its PCM16 samples to a peak
of 30,000, preserving timing and shape while making better use of the waveform's
height. No microphone, external recording, or remote service is involved.
The original demo recording isn't changed.

The current capture uses Playwright **1.66.1**, Chromium **161.0.8219.4**, a fresh context, a
1280 × 640 viewport, 2× device scale, `en-US`, UTC, a light color scheme, and
reduced motion. It waits for real audio readiness, waveform rendering, and seek
completion, then checks the native progress value and both waveform layers.
It also checks that the played layer is visible and clipped with a right inset
within one percentage point of 60%, allowing for whole-bar snapping at 40%
playback. Pixel counts alone don’t verify that displayed boundary.
Animations and transitions are disabled only in this composition. The pointer
rests in the outer margin, and the audio remains paused.

Exports:

- `hero@2x.png`: opaque 2560 × 1280 master.
- `hero.png`: opaque 1280 × 640 PNG, strictly below 1,000,000 bytes.
- `preview.png`: 640 × 320, downsampled from the final image.

The current exports are **39,859**, **35,401**, and **13,430** bytes,
respectively. The final image and half-size preview were visually inspected.

Inspect the final image and preview after regeneration. Run the focused browser
regression from the component repository root:

```sh
npm run test:browser -- test/browser/share-card.spec.js
```

After capture, stop the preview from the workspace root if you started it:

```sh
npm run servers:stop -- audio-progress
```

The package's explicit published-file list excludes this directory. Nothing
uploads a GitHub social preview or publishes a package. These capture checks
don't establish accessibility conformance; no assistive-technology testing
is implied.

**Alt text:** Audio playback paused at 40%, shown across a waveform.
