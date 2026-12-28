# Mooncut roadmap

Imagine the spaceship flying out of sight. The bear stops waving. The music keeps playing as the picture fades into the cockpit, where the pilot says, “I thought *you* packed the sandwiches.”

Here’s what we’d like to add to [Mooncut](../README.md) to make that story easier to tell. The voice acting section below now has a working first version. The [full guide](guide.md) covers what works today.

## 1. Background music across scenes

**Give the whole movie one soundtrack.**

Add a song once, choose where it starts, set the volume, and fade it in or out. Keep sounds like footsteps and dialogue with their scenes. The music follows the movie’s clock, so it keeps playing when the picture changes.

Try it with [Three Scenes](../Examples/Three-Scenes.mooncut). Start playback halfway through the second scene, then rearrange the scenes and export. The same point in the movie should always land on the same beat.

## 2. Voice acting and lip sync

The [first version of Talk](guide.md#give-an-actor-a-line) is available in **New → Talking Bear · voice demo**. Select a speaker to type and preview a line, change the delivery and frame a close-up. Save a reusable actor with its voice. Cuts and moves carry the recording and mouth timing together.

Mooncut now accepts the WAV and [JSON timing file](https://github.com/hazlema/unit-404/blob/main/docs/PERFORMANCE.md) from Unit 404, as well as plain recordings. Other Unit 404 cues such as glances, nods and expressions could extend the performance in a future version.

### How Unit 404 makes a character talk

- **Voice.** [Kokoro-82M](https://github.com/hazlema/unit-404/blob/main/tools/export_kokoro.py) supplies the optional local English voices. Unit 404 runs it in the browser with ONNX Runtime Web and WebAssembly. [Other voice options](https://github.com/hazlema/unit-404/blob/main/docs/VOICES.md) include tiny-voca and the built-in robot voice, SAM.
- **Pronunciation and timing.** Unit 404’s [voice worker](https://github.com/hazlema/unit-404/blob/main/src/voice-worker.js) uses tiny-voca’s **dizione** phonemizer through Pyodide to break words into speech sounds, called *phonemes*. Unit 404’s custom Kokoro export returns timing alongside the audio so the editor can tell when each sound starts and ends.
- **Lip sync.** Unit 404 [maps those sounds to seven mouth shapes](https://github.com/hazlema/unit-404/blob/main/src/neural.js), called *visemes*. The lips close for **M**, the teeth touch the lip for **F**, and the lips round for **OO**. The recording’s loudness, measured 60 times a second, controls how far the mouth opens.
- **Artwork.** A [rigged SVG avatar](https://github.com/hazlema/unit-404/blob/main/docs/RIGGING.md) can stretch a single drawing named `mouth` or swap between `mouth-closed`, `mouth-mid`, `mouth-wide`, `mouth-round`, `mouth-open`, `mouth-teeth`, and `mouth-fv`. Unit 404 also recognizes Preston Blair and Rhubarb mouth labels. Named eyes, eyebrows, and a head let the character blink, raise a brow, and nod.
