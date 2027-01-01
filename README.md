# audio-progress

[![npm version](https://img.shields.io/npm/v/@aarongustafson/audio-progress.svg)](https://www.npmjs.com/package/@aarongustafson/audio-progress)
[![CI status](https://img.shields.io/github/actions/workflow/status/aarongustafson/audio-progress/ci.yml?branch=main&label=CI)](https://github.com/aarongustafson/audio-progress/actions/workflows/ci.yml)
[![Minified + gzipped size](https://img.shields.io/bundlejs/size/@aarongustafson/audio-progress?format=minzip&label=min%2Bgzip)](https://bundlejs.com/?q=@aarongustafson/audio-progress)
[![License](https://img.shields.io/npm/l/@aarongustafson/audio-progress)](https://github.com/aarongustafson/audio-progress/blob/main/LICENSE)
[![Type definitions](https://img.shields.io/npm/types/@aarongustafson/audio-progress)](https://github.com/aarongustafson/audio-progress/blob/main/audio-progress.d.ts)

`<audio-progress>` adds a waveform and playback indicator to an audio player.
The waveform is read-only; the player handles playback and seeking.

## Demos

- [Live demo](https://aarongustafson.github.io/audio-progress/demo/) ([source](https://github.com/aarongustafson/audio-progress/blob/main/demo/index.html))
- [ESM CDN demo](https://aarongustafson.github.io/audio-progress/demo/esm.html) ([source](https://github.com/aarongustafson/audio-progress/blob/main/demo/esm.html))
- [Unpkg CDN demo](https://aarongustafson.github.io/audio-progress/demo/unpkg.html) ([source](https://github.com/aarongustafson/audio-progress/blob/main/demo/unpkg.html))

## Installation

Install the package:

```sh
npm install @aarongustafson/audio-progress
```

Import the registration module:

```js
import '@aarongustafson/audio-progress/define.js';
```

Then connect the component to an `<audio>` element using its `id`:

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

The `for` attribute points to an `<audio>` element in the same document. When the
component comes into view, it analyzes the recording and draws its waveform.
The bars change color as the track plays. Add `playhead` if you’d rather see a
moving line. Set `start` and `end` to show only part of the track, but be aware
visual progress will only be shown within the clip.

The component is not interactive—it doesn’t play, pause, or seek the audio. Keep
the audio player’s controls available if you need that functionality.

The component creates a native `<progress>` element as well as a `<canvas>`.
The native progress bar is visible while the waveform loads
or if it fails.

With reduced motion enabled, the component updates on media events instead of
animating every frame.

### Marks and highlights

Marks are vertical lines that point out moments, like a chorus. You can have as
many as you like. A highlight shades a stretch of the track, and there’s only
one at a time. All times are in seconds:

```html
<audio-progress
  for="song"
  marks='[{ "time": 42, "label": "Chorus" }]'
  highlight='{ "start": 60, "end": 90, "label": "Solo" }'
></audio-progress>
```

Each mark needs a `time`, and a highlight needs a `start` and `end`. Both also
accept an optional `label` and `color`. If you’ve clipped the track, marks
outside the clip are hidden and the highlight is trimmed to fit.

Screen reader users get the same information as a description on the progress
element, and hear an announcement when you add or remove something with
JavaScript. Times are spoken in words, like “1 minute, 5 seconds”.

The component supports local blob URLs and HTTP(S) audio it can fetch and
decode. Cross-origin audio requires CORS permission, even if the player can play
it. Fetching uses `same-origin` credentials unless the audio element has
`crossorigin="use-credentials"`. Streams from `srcObject` and audio with an
unknown or infinite duration aren’t supported for waveform analysis.

## Attributes and properties

| Attribute   | Property    | Default             | Purpose                                           |
| ----------- | ----------- | ------------------- | ------------------------------------------------- |
| `for`       | `htmlFor`   | absent              | `id` of the `<audio>` element                     |
| `start`     | `start`     | `0`                 | Start of the displayed range, in seconds          |
| `end`       | `end`       | audio duration      | End of the displayed range, in seconds            |
| `label`     | `label`     | `Playback position` | Accessible name of the generated progress         |
| `cache-key` | `cacheKey`  | absent              | Stable identity for persistent local-file caching |
| `playhead`  | `playhead`  | `false`             | Show a playhead instead of coloring played bars   |
| `alignment` | `alignment` | `middle`            | Align bars at `top`, `middle`, or `bottom`        |
| `marks`     | `marks`     | none                | JSON array of marks                               |
| `highlight` | `highlight` | none                | JSON object describing the highlight              |

The `marks` and `highlight` properties are read-only; change them with the
[scripting methods](#scripting) or the attributes.

Use `label` to translate the progress indicator or give it a name that fits your
application. It can’t be empty.

The range must fit between zero and the duration. The `start` value must be
equal to or greater than zero and `end` must be larger than `start`. Invalid
configuration reports an error and leaves progress indeterminate until it’s corrected.

### Translating messages

You can change any of the sentences the component says, using an attribute or
the matching property:

| Attribute                   | Default                                     |
| --------------------------- | ------------------------------------------- |
| `mark-added-message`        | `{label} mark added at {time}`              |
| `mark-removed-message`      | `{label} removed from {time}`               |
| `marks-removed-message`     | `All marks removed`                         |
| `highlight-added-message`   | `{label} highlighted from {start} to {end}` |
| `highlight-removed-message` | `Highlight removed`                         |
| `marks-description-message` | `Marks: {marks}`                            |
| `mark-description-message`  | `{label} at {time}`                         |
| `unlabeled-mark-label`      | `Untitled`                                  |
| `unlabeled-highlight-label` | `Section`                                   |

To translate every player on a page at once, add this before registering the
component:

```html
<script type="application/json" data-audio-progress-config>
  { "mark-added-message": "Marca {label} añadida en {time}" }
</script>
```

Attributes win over page settings. The nearest `lang` attribute determines how
times are spoken, but it doesn’t translate your sentences. If you change `lang`
or the page settings later, call `refresh()`.

## Styling

The component defaults to a height of 5rem and renders inline. You can set the
component’s width using CSS. Use these custom properties to control the waveform
and the height of the display:

| Property                           | Default                                     |
| ---------------------------------- | ------------------------------------------- |
| `--audio-progress-color`           | `CanvasText`                                |
| `--audio-progress-background`      | `Canvas`                                    |
| `--audio-progress-played-color`    | `#007ac2`                                   |
| `--audio-progress-playhead-color`  | `LinkText`                                  |
| `--audio-progress-bar-width`       | `3px`                                       |
| `--audio-progress-bar-gap`         | `2px`                                       |
| `--audio-progress-bar-radius`      | `0px`                                       |
| `--audio-progress-playhead-width`  | `2px`                                       |
| `--audio-progress-height`          | `5rem`                                      |
| `--audio-progress-mark-color`      | `LinkText`                                  |
| `--audio-progress-mark-width`      | `2px`                                       |
| `--audio-progress-highlight-color` | `color-mix(in srgb, Mark 33%, transparent)` |

A `color` on an individual mark or highlight overrides these. In forced-colors
mode, marks use the system highlight color and the highlight is shown as two
edge lines.

Widths must be positive CSS lengths; the gap and radius can be zero. In
the default middle alignment, the radius value rounds both ends. With top or
bottom alignment, it rounds the free end and leaves the anchored edge flat.
The radius is limited to half the bar’s width and height.

Each bar approximates the root mean square (RMS) audio level across its width
and the following gap, combining all channels. Brief peaks have less influence
than they would in a peak waveform, and wider spacing shows less detail.
Played bars change color as playback passes their midpoint; the native
progress value remains precise.

The waveform follows the component’s computed text direction. In RTL, the
track starts on the right. Changes to `dir`, `class`, or inline `style` on the
component or an ancestor update it automatically. After other theme or direction
changes, such as a stylesheet or media-query change, call `refresh()`.

Choose colors that remain distinct in light, dark, and forced-colors modes.
Without a playhead, the component warns in the console if the resolved played
and unplayed colors match.

## Scripting

The component exposes three read-only properties: `audio` is the associated
`<audio>` element (or `null`), `loading` indicates that waveform data is
pending, and `waveformReady` indicates that a waveform has been drawn for
the current range.

To manage marks and the highlight:

```js
const player = document.querySelector('audio-progress');

player.addMark({ time: 12, label: 'Verse' });
player.removeMark({ time: 12, label: 'Verse' }); // Matches time and label
player.removeAllMarks();
player.addHighlight({ start: 30, end: 45 }); // Replaces any current highlight
player.removeHighlight();
```

Invalid values throw a `TypeError`. `removeMark()` and `removeHighlight()`
return `false` when there’s nothing to remove.

Call `refresh()` after adding or replacing the referenced `<audio>` element,
after changing theme styles without a resize, or to retry failed analysis.
Source, range, size, and system theme changes update automatically.

These events both bubble and cross shadow boundaries; neither is cancelable:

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
recording at a time and reuses validated waveform data between instances. It stores a much smaller
set of levels for drawing, but decoding itself still needs the full recording
in memory. Very short clips have limited detail: the reduced waveform contains
up to 200 levels per second.

The component keeps a bounded cache of levels in memory and will try to save
them in IndexedDB (if available) for later visits. Remote audio uses its absolute URL
as the cache identity. For a local file, provide a stable `cache-key`; a temporary
blob URL alone is only cached in memory. An explicit key overrides the URL, so
change it when the recording changes. Entries using different credential modes
aren’t shared.

Persistent entries expire after 30 days without use. Before reusing remote
data from memory or IndexedDB, each request makes an authorized HEAD request
and requires a matching ETag or Last-Modified validator. Failed validation,
including authorization denials, unsupported HEAD requests, missing validators,
and network errors, requires a fresh successful GET and analysis. If that GET
fails, enhancement reports a waveform error instead of displaying cached data;
the native audio player remains available. Successful fallback after a failed
HEAD reports the revalidation warning through the existing storage error event.

Responses marked `no-store` aren’t retained in memory or IndexedDB. Remote
requests don’t share pending work, so each caller gets its own authorization
check. Local blob URLs still share decoding and cached results unless marked
`no-store`. Older persistent records are discarded when encountered.

The cache stores levels and metadata, not audio files. URLs and keys are stored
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

When an application changes accounts, clear its waveform cache and remove or
replace existing waveform instances so previously rendered content isn’t left
on screen. Scope local-file keys to the account and recording without putting
credentials or other secrets in the key. The component can check remote
authorization on new loads, but it doesn’t observe application login state.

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
