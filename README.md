# audio-progress

[![npm version](https://img.shields.io/npm/v/@aarongustafson/audio-progress.svg)](https://www.npmjs.com/package/@aarongustafson/audio-progress)
[![CI status](https://img.shields.io/github/actions/workflow/status/aarongustafson/audio-progress/ci.yml?branch=main&label=CI)](https://github.com/aarongustafson/audio-progress/actions/workflows/ci.yml)
[![Minified + gzipped size](https://img.shields.io/bundlejs/size/@aarongustafson/audio-progress?format=minzip&label=min%2Bgzip)](https://bundlejs.com/?q=@aarongustafson/audio-progress)
[![License](https://img.shields.io/npm/l/@aarongustafson/audio-progress)](https://github.com/aarongustafson/audio-progress/blob/main/LICENSE)
[![Type definitions](https://img.shields.io/npm/types/@aarongustafson/audio-progress)](https://github.com/aarongustafson/audio-progress/blob/main/audio-progress.d.ts)

`<audio-progress>` adds a waveform and playback indicator to an audio player.
The waveform is read-only; the player handles playback and seeking.

**Not yet published.** Explore the
[demo source](examples/index.json). The
[hosted demo](https://aarongustafson.github.io/audio-progress/demo/) needs to be
deployed, and the [CDN examples](https://aarongustafson.github.io/audio-progress/demo/esm.html)
need the package to be published.

## Installation

Once the package is published, install it:

```sh
npm install @aarongustafson/audio-progress
```

Import the registration module:

```js
import '@aarongustafson/audio-progress/define.js';
```

Then connect the component to an audio element using its ID:

```html
<audio id="song" controls src="song.mp3"></audio>
<audio-progress for="song"></audio-progress>
```

To register it yourself, import the class from the package root or
`audio-progress.js`. Neither registers the element:

```js
import { AudioProgressElement } from '@aarongustafson/audio-progress';

customElements.define('audio-progress', AudioProgressElement);
```

The registration module also exports `defineAudioProgress(tagName?)`. It
registers the element once and returns `true`, or returns `false` when a browser
registry isn’t available.

## Behavior

The `for` attribute points to an audio element in the same document. When the
component comes into view, it analyzes the recording and draws its waveform.
The bars change color as the track plays. Add `playhead` if you’d rather see a
moving line, or set `start` and `end` to show part of the track. Those values
are in seconds and can include fractions, such as `2.5`. A clip fills the
available width without changing playback. Outside the clip, the playhead
disappears and progress stays at the nearest edge.

The component doesn’t play, pause, or seek the audio. Keep the audio player’s
controls available. They still work without JavaScript or if the waveform
can’t load.

The component creates a native progress element as well as a canvas. Progress
remains available to assistive technology, and the canvas is hidden from the
accessibility tree. The native progress bar is visible while the waveform loads
or if it fails. In played-color mode, it also stays visible for clips, when
audio controls are absent, and in forced colors. Otherwise, the audio controls
provide a visible way to follow progress without relying on color. Playback
updates aren’t announced as live messages.

With reduced motion enabled, the component updates on media events instead of
animating every frame. Provide a transcript or other media alternative as
appropriate for your audio.

The component supports local blob URLs and HTTP(S) audio it can fetch and
decode. Cross-origin audio needs CORS permission, even if the player can play
it. Fetching uses `same-origin` credentials unless the audio element has
`crossorigin="use-credentials"`. Streams from `srcObject` and audio with an
unknown or infinite duration aren’t supported for waveform analysis.

## Attributes and properties

| Attribute   | Property    | Default             | Purpose                                           |
| ----------- | ----------- | ------------------- | ------------------------------------------------- |
| `for`       | `htmlFor`   | absent              | ID of the audio element                           |
| `start`     | `start`     | `0`                 | Start of the displayed range, in seconds          |
| `end`       | `end`       | audio duration      | End of the displayed range, in seconds            |
| `label`     | `label`     | `Playback position` | Accessible name of the generated progress         |
| `cache-key` | `cacheKey`  | absent              | Stable identity for persistent local-file caching |
| `playhead`  | `playhead`  | `false`             | Show a playhead instead of coloring played bars   |
| `alignment` | `alignment` | `middle`            | Align bars at `top`, `middle`, or `bottom`        |

Use `label` to translate the progress indicator or give it a name that fits your
application. The range must satisfy `0 <= start < end <= duration`, using
finite numbers, and the label can’t be empty. Invalid configuration reports an
error and leaves progress indeterminate until it’s corrected.

`playhead` is a boolean attribute: even `playhead="false"` enables it. Set the
property to `false` to remove it. Setting another property to `null` or
`undefined` removes its attribute. The `start` and `end` getters return numbers
(`end` returns `null` when absent); malformed numbers return `NaN`. String
getters return the authored value or `null` when absent, except `label` and
`alignment`, which return their defaults. An unsupported alignment reports an
error. Related attribute changes are combined in a microtask.

## Styling

Set the component’s width with CSS. These custom properties control the
waveform:

| Property                          | Default      |
| --------------------------------- | ------------ |
| `--audio-progress-color`          | `CanvasText` |
| `--audio-progress-background`     | `Canvas`     |
| `--audio-progress-played-color`   | `#007ac2`    |
| `--audio-progress-playhead-color` | `LinkText`   |
| `--audio-progress-bar-width`      | `3px`        |
| `--audio-progress-bar-gap`        | `2px`        |
| `--audio-progress-bar-radius`     | `0px`        |
| `--audio-progress-playhead-width` | `2px`        |
| `--audio-progress-height`         | `5rem`       |

Widths must be positive CSS lengths; the gap and radius can also be zero. In
the default middle alignment, the radius rounds both ends. With top or bottom
alignment, it rounds the free end and leaves the anchored edge flat. The radius
is limited to half the bar’s width and height. Invalid lengths report a render
error and leave native progress visible.

The component rounds bar widths and gaps to device pixels. Each bar represents
the peak across its width and the following gap, so wider spacing shows less
detail. Played bars change color as playback passes their midpoint; the native
progress value remains precise.

Choose colors that remain distinct in light, dark, and forced-colors modes.
Without a playhead, the component warns in the console if the resolved played
and unplayed colors match. It warns once until the colors differ or the
playhead is enabled; forced colors don’t trigger this warning.

The waveform follows the component’s computed text direction. In RTL, the
track starts on the right. Changes to `dir`, `class`, or inline `style` on the
component or an ancestor update it automatically. After other theme or direction
changes, such as a stylesheet or media-query change, call `refresh()`.

## Scripting

The component exposes three read-only properties: `audio` is the associated
audio element (or `null`), `loading` indicates that waveform data is pending,
and `waveformReady` indicates that a waveform has been drawn for the current
range.

Call `refresh()` after adding or replacing the referenced audio element, after
changing theme styles without a resize, or to retry failed analysis. Source,
range, size, and system theme changes update automatically. On disconnection,
the component removes its listeners and observers and stops animating; shared
analysis may continue for other instances.

Listen for these events on the component. Both bubble and cross shadow
boundaries; neither is cancelable.

- `audio-progress:load`: waveform data is available. `event.detail.duration`
  is the recording’s duration in seconds. Changing a clip doesn’t fire another
  load event.
- `audio-progress:error`: something went wrong. `event.detail` contains
  `{ phase, error }`; the phase is `configuration`, `waveform`, `storage`, or
  `render`. The error is also logged to the console.

The component doesn’t insert an error message into the page or interrupt
playback. Listen for errors if your application needs to offer its own recovery
instructions.

## Memory management

Drawing a waveform means downloading and decoding the whole recording, which
can take considerable memory for a long track. The component analyzes one
recording at a time and shares work between instances. It stores a much smaller
set of peaks for drawing, but decoding itself still needs the full recording
in memory. Very short clips have limited detail: the reduced waveform contains
200 peaks per second.

The component keeps a bounded cache of peaks in memory and can save them in
IndexedDB for later visits. Remote audio uses its absolute URL as the cache
identity. For a local file, provide a stable `cache-key`; a temporary blob URL
alone is only cached in memory. An explicit key overrides the URL, so change
it when the recording changes. Entries using different credential modes aren’t
shared.

Persistent entries expire after 30 days without use. For remote audio, the
component checks server validators when available and refreshes changed
recordings. If validation fails or validators aren’t available, it can use an
unexpired entry. Responses marked `no-store` aren’t saved. Storage and
revalidation failures report errors; in-memory operation can continue.

The cache stores peaks and metadata, not audio files. URLs and keys are stored
as metadata, so don’t put secrets in them. The browser may evict the cache; it
isn’t a backup.

To clear one recording or all of this component’s cached waveforms:

```js
import { clearWaveformCache } from '@aarongustafson/audio-progress';

await clearWaveformCache('library-song-42'); // A cache-key or absolute URL
await clearWaveformCache(); // All audio-progress entries
```

Clearing affects future requests and prevents pending writes from restoring
cleared entries. It doesn’t remove waveforms already on screen. The promise
rejects if persistent entries can’t be cleared.

## Development

```sh
npm ci --strict-allow-scripts --allow-git=none --allow-remote=none
npm run test:run
npm run test:types
npm run test:browser
npm run lint
npm run examples:build
npm run pages:build
```

Edit the [example sources](examples/README.md), then rebuild the demo rather
than editing generated pages or shared assets. To regenerate the synthetic
audio, run `node scripts/build-demo-audio.js`.

## License

[MIT](LICENSE)
