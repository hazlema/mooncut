# Mooncut roadmap

Imagine the spaceship flying out of sight. The bear stops waving. The music keeps playing as the picture fades into the cockpit, where the pilot says, “I thought *you* packed the sandwiches.”

Here’s what we’d like to add to [Mooncut](../README.md) to make that story easier to tell. These are planned features in a suggested order. The [full guide](guide.md) covers what works today.

## 1. Range selection in Advanced mode

**Work on just the moment between the wave and the punchline.**

Drag across the timeline to mark a stretch of time. Adjust either end and play it on a loop until the timing feels right. Choose which layers to include so you can move a gesture and its sound effect together.

Try selecting the last second of the wave and moving it into a gap. Locked layers and everything outside the selection should stay put. One **Undo** should restore the whole edit.

## 2. Background music across scenes

**Give the whole movie one soundtrack.**

Add a song once, choose where it starts, set the volume, and fade it in or out. Keep sounds like footsteps and dialogue with their scenes. The music follows the movie’s clock, so it keeps playing when the picture changes.

Try it with [Three Scenes](../Examples/Three-Scenes.mooncut). Start playback halfway through the second scene, then rearrange the scenes and export. The same point in the movie should always land on the same beat.

## 3. Scene transitions

**Choose how one scene gives way to the next.**

Keep a straight cut for a surprise, dissolve between two places, or fade through black to suggest time passing. Pick the transition between two thumbnails in **Scenes**, adjust its length, and preview just that change.

The first test is a one-second dissolve between two five-second scenes. With one second of overlap, the movie should run for nine seconds. The soundtrack should play straight through, and the exported video should match the preview.

## 4. Voice acting and lip sync

**Cast a specially rigged avatar, give it a line, and direct the delivery.**

Save a character’s drawing and voice together. Type a line, listen to a take, and adjust the pauses, pace, pitch, or emphasis. Try “*You* forgot me?” and “You forgot *me*?” Keep the take you like, then move it on the timeline with its mouth movements attached.

The first step is to bring a performance over from [Unit 404](https://github.com/hazlema/unit-404). Its **Export timeline** already pairs a WAV recording with a [JSON timing file](https://github.com/hazlema/unit-404/blob/main/docs/PERFORMANCE.md). Use that pair to get one avatar talking in Mooncut, then add voice generation inside the editor.

Try moving a line, saving the movie, and reopening it on a computer without the voice installed. The project should keep the recording and its cues together so the lips still match the voice in both preview and export.

### How Unit 404 makes a character talk

- **Voice.** [Kokoro-82M](https://github.com/hazlema/unit-404/blob/main/tools/export_kokoro.py) is the engine to bring over for expressive speech. Unit 404 runs it in the browser with ONNX Runtime Web and WebAssembly. [Other voice options](https://github.com/hazlema/unit-404/blob/main/docs/VOICES.md) include tiny-voca and the built-in robot voice, SAM.
- **Pronunciation and timing.** Unit 404’s [voice worker](https://github.com/hazlema/unit-404/blob/main/src/voice-worker.js) uses tiny-voca’s **dizione** phonemizer through Pyodide to break words into speech sounds, called *phonemes*. Unit 404’s custom Kokoro export returns timing alongside the audio so the editor can tell when each sound starts and ends.
- **Lip sync.** Unit 404 [maps those sounds to seven mouth shapes](https://github.com/hazlema/unit-404/blob/main/src/neural.js), called *visemes*. The lips close for **M**, the teeth touch the lip for **F**, and the lips round for **OO**. The recording’s loudness, measured 60 times a second, controls how far the mouth opens.
- **Artwork.** A [rigged SVG avatar](https://github.com/hazlema/unit-404/blob/main/docs/RIGGING.md) can stretch a single drawing named `mouth` or swap between `mouth-closed`, `mouth-mid`, `mouth-wide`, `mouth-round`, `mouth-open`, `mouth-teeth`, and `mouth-fv`. Unit 404 also recognizes Preston Blair and Rhubarb mouth labels. Named eyes, eyebrows, and a head let the character blink, raise a brow, and nod.
