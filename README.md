# Mooncut

**Use your imagination and ask for the impossible.**

Mooncut is a 2D animation editor that runs in your browser. Drag your cast into place, give the actors their lines and direct the action in plain English. You can still grab a hand, move a keyframe or give a joke another half second to land.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: no-preference)" srcset="doc/media/northern-lights.webp">
    <img src="doc/media/northern-lights.png" width="640" alt="A bear follows a golden spaceship with its eyes and waves as it flies over a lake under the northern lights.">
  </picture>
</p>

**[Download Mooncut and the examples](https://github.com/hazlema/mooncut/archive/refs/heads/main.zip)** · [Full guide](doc/guide.md) · [Prompts to try](doc/prompts.md) · [Keyboard shortcuts](doc/guide.md#playback-and-project-shortcuts) · [Roadmap](doc/roadmap.md)

Unzip the download, open the folder, and double-click **Mooncut.html**. You can make the cartoon above entirely offline, with nothing to install and no account to set up.

**[Mooncut for desktop](doc/desktop.md)** opens the editor in its own window, starts and stops the local server for you, and keeps a separate workspace by default. The [build guide](doc/desktop.md#build-a-release) covers Linux x64, Windows x64 and Intel Macs.

Mooncut [checks GitHub for updates](doc/desktop.md#updates-and-privacy) on the first launch each day. Choose **… → Check for updates** to turn off daily checks or check manually.

Choose **New → [Pip and the Spotlight](Examples/Pip-and-the-Spotlight.mooncut)** and press **F5** to watch the chase. To direct your own take on the same stage, choose **New → Pip starter scene**.

> Have the spotlight chase Pip. The first two times it catches him, he bolts. The third time, hold for half a second. Then he realizes he has an audience and starts dancing.

[Try the chase yourself](doc/prompts.md#pip-and-the-spotlight) with a starter scene, a finished take and directions for changing the ending. You can even [apply the whole performance offline](doc/prompts.md#try-the-whole-edit-offline) and undo it in one step. For open-ended directions, [connect Codex](doc/guide.md#start-with-codex) or [choose another director](doc/guide.md#how-directions-work).

## Keep these keys handy

| Key | What it does |
| --- | --- |
| **F5** | Play or pause the current scene. |
| **F6** | Play the whole movie from the beginning. |
| **Ctrl+S** | Update the project in its workspace. Give an untitled project a name on its first save. |
| **Ctrl+P** | Open **Publish**. Choose **Project Export** for an editable copy or **Video · WebM** for the finished movie. |
| **A** / **T** | Open **Assets** or toggle the **Timeline**. |
| **@** | Find a layer by name while writing a direction. |

On a Mac, **Command+S** and **Command+P** work too. Open **… → Commands & shortcuts** in Mooncut for a reminder or [see the editing shortcuts](doc/guide.md#editing-shortcuts).

## Make the bear wait

Choose **New → Wave goodbye · rig demo** and press **Play**. Watch the bear’s eyes as the spaceship goes by. The ship is the bear’s cue to wave. What happens if the ship is late?

![Mooncut with the purple spaceship selected and “Make the spaceship bigger” typed below the picture.](doc/media/wave-goodbye.png)

1. **Make the ship bigger.** Pause while the ship is in view. With **Quick edits** selected below the picture, type “Make the spaceship bigger” and press **Enter**.
2. **Delay the flyby.** Click **Timeline** and drag the [purple bar beside **Spaceship**](doc/media/timeline.png) a little to the right. Play from the start. The bear waits to wave, even though you only moved the ship. Click **Timeline** again to go back.
3. **Give the ship a new paint job.** Type “Make the saucer gold” and press **Enter**. Try swapping “gold” for your favorite color.
4. **Bring out the northern lights.** Type “Hide the night sky” and press **Enter** to clear the original sky. Choose **Assets → Backgrounds**, click **Aurora Lake**, then **Done**. Press **Play** to see the lights move across the water.

![Six of Mooncut’s 15 animated backgrounds, including Aurora Lake in the top left and Midnight Run in the bottom right.](doc/media/backgrounds.png)

**Save your version** with **Ctrl+S**. To open the version shown at the top, choose **New → [Northern Lights](Examples/Northern-Lights.mooncut)**.

## Give the actors their lines

Choose **New → Talking Bear · voice demo** to hear a finished line. To record your own scene, open **Assets → Actors**, add a character and choose **Done**. Extend the actor’s one-second bar in **Timeline** to cover the shot. Put the playhead where the line starts, click the actor and choose **Talk**.

With [OpenAI Sound through Codex](doc/guide.md#direct-a-performance-with-openai-sound), you can direct the delivery separately from the words.

| Field | Try this with Santa |
| --- | --- |
| **Dialogue** | For some reason Grandma is rocking. |
| **Acting direction** | You’re reporting live from the living room. Start very seriously. On “rocking,” let the audience hear that you’ve just understood the joke. |

Use **Sample** to audition a voice and **Generate** to hear the line. Try **New take**, compare the readings and choose **Add line**. [Save a preset](doc/guide.md#save-a-voice-preset) to bring those settings back next episode. You can also [use a recording or the local Kokoro pack](doc/guide.md#local-speech-and-recordings).

## What will you make next?

- **A two-person comedy.** Add Grandma and Santa from the [cast](doc/guide.md#give-an-actor-a-line). Give them [three lines and an awkward silence](doc/prompts.md#grandma-and-santa). Slide their voice clips to change who interrupts whom. The mouths and camera close-ups follow the clips.
- **A birthday greeting.** Choose **New → Photo slideshow** and pick up to 20 photos. Mooncut adds gentle zooms and fades. Use **+ → Add text** for the birthday message, then drag it into place.
- **A cartoon with a recurring cast.** Drop your artwork onto the picture. Mooncut keeps it in **Assets** for the next scene. You can even [give a drawing moving parts](doc/guide.md#rig-an-svg-once-and-reuse-it) so a lamp bends at the elbow or a character turns its head.
- **A story with sound.** Pause where the door should slam, then drop in a sound file. Drag the highlight in **Full song** to [choose the part you want](doc/guide.md#choose-part-of-a-song). For [music across scenes](doc/guide.md#play-music-across-scenes), open **Scenes → Soundtrack** and choose a song once. Click **Play mix** to set the volume against dialogue.

Use **Scenes** to add a shot or change the order. Click a thumbnail to jump back to the editor. Choose **New → [Three Scenes](Examples/Three-Scenes.mooncut)**, open **Scenes** and click **No transition** under the postcard. [Dissolve into the night sky](doc/guide.md#add-a-scene-transition), wipe across the frame or switch channels with a burst of **Static**. Set **Static volume** to taste. Press **F6** to hear the cut with your soundtrack.

![The Scenes view shows an animated postcard, a shooting star, and Grandma by the fireplace, ready to play as one 25-second movie.](doc/media/scenes.png)

## Put a favorite direction within reach

Click a drawing or sound to see [quick actions above the prompt](doc/guide.md#quick-access). Type **@** to pick a layer. Open **Commands** to fade the selected segment in or out, or [save your own steps](doc/guide.md#save-a-direction). A command that uses `%segment%` follows whichever clip you select.

When the shots are in place, try **Commands → Smooth & enhance → This scene** with an AI director. Like the result? Undo the trial, reopen the command and [run the batch on **All scenes**](doc/guide.md#run-a-batch). Press **F6** to watch, then **Esc** to return. **Ctrl+Z** undoes the entire batch.

## Keep a copy and share your movie

Opening **Mooncut.html** directly keeps workspace saves in this browser. The [local server](doc/guide.md#start-with-codex) saves projects in [workspace folders on disk](doc/guide.md#where-the-artwork-lives).

- **To work on a series**, put its projects in one [workspace](doc/guide.md#switch-workspaces). Choose **… → Save to workspace** to save your movie, or **Save as…** for a separate version. Click the project name at the top left to open another movie or start a new one with the same assets.
- **To download a copy**, press **Ctrl+P** to open **Publish** and choose **Project Export**. The `.mooncut` file keeps your scenes, artwork, and sound together. Reopen it with **New → Open project**.
- **To keep just one shot**, open **Scenes** and choose **… → Save scene** under its thumbnail. You’ll get a separate editable `.mooncut` file.
- **To send the movie to someone**, choose **Publish → Video · WebM**. Keep the tab open and visible until the video downloads.
- **To save a picture**, pause on your favorite moment and choose **Publish → Current frame · PNG**.

For the next shot, [give the bear stage fright](doc/prompts.md#the-late-wave), [draw a pilot for the spaceship](doc/guide.md#generate-a-drawing) or [make a light respond to music](doc/prompts.md#the-last-beat).
