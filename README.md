<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="doc/media/logo-on-dark.svg">
    <img src="doc/media/logo-on-light.svg" alt="MoonCut" height="56">
  </picture>
</h1>

**Put your cast on the stage. Say what happens. MoonCut animates it.**

MoonCut is a 2D animation editor that runs in your browser. Drop in your own drawings or pick from the included cast, then direct the scene in plain English. An AI director works out the poses, the timing and the keyframes using the artwork already in your scene. You never build a walk cycle or pose a joint frame by frame.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: no-preference)" srcset="doc/media/pip.webp">
    <img src="doc/media/pip.png" width="768" alt="Pip, a little mouse in a bow tie, dodges a spotlight twice. On the third catch he dances, leaps and bows.">
  </picture>
</p>

The scene started as a mouse, a spotlight and an empty stage. This is the direction:

> Have the spotlight chase Pip. The first two times it catches him, he bolts. The third time, hold for half a second. Then he realizes he has an audience and starts dancing.

The director staged 12 seconds across 17 layers: the chase, Pip’s expressions, the footwork and the bow. All of it lands as ordinary keyframes, so you can still grab a hand, move a key or give the joke another half second to land.

**[Download MoonCut for Linux, Windows or Intel Mac](https://github.com/hazlema/mooncut/releases/latest)** · [Desktop setup](doc/desktop.md) · [Browser edition and examples](https://github.com/hazlema/mooncut/archive/refs/heads/main.zip)

[Prompts to try](doc/prompts.md) · [Full guide](doc/guide.md) · [Roadmap](doc/roadmap.md)

## How it works

1. **Add your cast.** Drop artwork onto the picture, or open **Assets** for actors, props, rigs and 15 animated backgrounds. Whatever you add stays in **Assets** for the next scene.
2. **Say what happens.** Type a direction under the picture. Type **@** to point at a layer by name.
3. **Watch it, then direct the part that needs work.** [Mark a region](doc/guide.md#direct-one-moment) to revise one moment and keep the rest. **Ctrl+Z** undoes a whole direction in one step.

## Directions instead of keyframes

| You want | You type |
| --- | --- |
| A chase that turns into a joke | Have @Spotlight chase @Pip. The first two times the light catches him, he gets away. The third time he gets caught, he starts dancing. |
| A reaction with character | As @Spaceship passes, have @Bear lift a paw, hesitate, then wave twice as fast to catch up. Let the eyes lead the head. |
| A dance that follows the music | On each hit, raise @Spotlight to full brightness. Have @Pip alternate left and right kicks. On the very last hit, let the light pulse alone. |
| A whole shot from nothing | Make a title card that’s afraid of heights. Spell “UP” with two separate text layers on a high ledge. The U looks over the edge and backs away. |
| A fix that protects what you like | Keep the ledge, colors and final pose. Just before the P jumps, have the U lean in as if to stop it. Let the U arrive three frames too late. |

Each of these comes with a starter scene and a finished take in [Prompts to try](doc/prompts.md).

## Shape a move by hand

Select a layer in **Timeline** and open [Motion Designer](doc/guide.md#motion-designer). Scrub to the top of a jump and drag the character higher. MoonCut adds a key at that moment. Pull the Bézier handles to round out the arc.

For another view of the jump, try **… → [2.5D stage preview](doc/stage.md)**. Turn the stage, place the characters on the floor and export a still or a scene with audio. This experimental view resets when you close it, so export before you leave.

## Bring your own artwork

Drop a drawing onto the picture and it joins the scene. To make a character bend, [rig the SVG once](doc/guide.md#rig-an-svg-once-and-reuse-it) by pinning the parts together. After that the director moves the lamp’s elbow or turns the character’s head for you, in every scene you use it. A face with a mouth becomes [an actor who can talk](doc/guide.md#set-up-a-drawing).

No artwork yet? [Describe a drawing](doc/guide.md#generate-a-drawing) and name the pieces you want to move, or [describe a background](doc/guide.md#generate-a-background).

## Try it

Open the [desktop app](doc/desktop.md) or unzip the [browser edition](https://github.com/hazlema/mooncut/archive/refs/heads/main.zip) and double-click **MoonCut.html**. You can try the examples offline without an account.

**See a direction land, offline.** Choose **New → Pip starter scene**. Open [Pip-animation.json](Examples/Pip-animation.json), copy the whole file, paste it into the prompt and press **Enter**. The empty stage becomes the chase above. Press **F6** to watch and **Ctrl+Z** to take it all back.

**Direct your own.** Open-ended directions need an AI director. Pick one:

| Director | Setup |
| --- | --- |
| **Use another chat** | None. Copy the prompt MoonCut prepares, send it to the assistant you already use and paste the reply back. |
| **[Codex](doc/guide.md#start-with-codex)** | Install the Codex CLI and run `codex login`. The [desktop app](doc/desktop.md) or `npm start` finds it. A ChatGPT login needs no API key. |
| **Browser AI** | Offered when your browser has an on-device model. |
| **[Your own model](doc/guide.md#alternative-model-server)** | Point the local server at any OpenAI-compatible endpoint. |

Without a director, **Quick edits** still handles simple changes offline, such as “Make the spaceship bigger” or “Make the saucer gold.” [How directions work](doc/guide.md#how-directions-work) explains what each one can do and what it gets to see.

## Make the bear wait

Choose **New → Wave goodbye · rig demo** and press **Play**. Watch the bear’s eyes as the spaceship goes by. The ship is the bear’s cue to wave. What happens if the ship is late?

![MoonCut with the purple spaceship selected and “Make the spaceship bigger” typed below the picture.](doc/media/wave-goodbye.png)

1. **Delay the flyby.** Click **Timeline** and drag the [purple bar beside **Spaceship**](doc/media/timeline.png) a little to the right. Play from the start. The bear waits to wave, even though you only moved the ship.
2. **Give the bear stage fright.** With an AI director, type “As @Spaceship passes, have @Bear lift a paw, hesitate, then wave twice as fast to catch up.” Move the ship again. The new performance still follows it.
3. **Touch up the ship.** Pause while it is in view. Type “Make the spaceship bigger” and press **Enter**, then “Make the saucer gold.” These work offline in **Quick edits** too.
4. **Bring out the northern lights.** Type “Hide the night sky” and press **Enter**. Choose **Assets → Backgrounds**, click **Aurora Lake**, then **Done**. Press **Play** to see the lights move across the water.

![Six of MoonCut’s 15 animated backgrounds, including Aurora Lake in the top left and Midnight Run in the bottom right.](doc/media/backgrounds.png)

**Save your version** with **Ctrl+S**. To open a finished take, choose **New → [Northern Lights](Examples/Northern-Lights.mooncut)**.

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
- **A birthday greeting.** Choose **New → Photo slideshow** and pick up to 20 photos. MoonCut adds gentle zooms and fades. Use **+ → Add text** for the birthday message, then drag it into place.
- **A story with sound.** Pause where the door should slam, then drop in a sound file. Drag the highlight in **Full song** to [choose the part you want](doc/guide.md#choose-part-of-a-song). For [music across scenes](doc/guide.md#play-music-across-scenes), open **Scenes → Soundtrack** and choose a song once. Click **Play mix** to set the volume against dialogue.

Use **Scenes** to add a shot or change the order. Click a thumbnail to jump back to the editor. Choose **New → [Three Scenes](Examples/Three-Scenes.mooncut)**, open **Scenes** and click **No transition** under the postcard. [Dissolve into the night sky](doc/guide.md#add-a-scene-transition), wipe across the frame or switch channels with a burst of **Static**. Set **Static volume** to taste. Press **F6** to hear the cut with your soundtrack.

![The Scenes view shows an animated postcard, a shooting star, and Grandma by the fireplace, ready to play as one 25-second movie.](doc/media/scenes.png)

## Put a favorite direction within reach

Click a drawing or sound to see [quick actions above the prompt](doc/guide.md#quick-access). Open **Commands** to fade the selected segment in or out, or [save your own steps](doc/guide.md#save-a-direction). A command that uses `%segment%` follows whichever clip you select.

When the shots are in place, try **Commands → Smooth & enhance → This scene** with an AI director. Like the result? Undo the trial, reopen the command and [run the batch on **All scenes**](doc/guide.md#run-a-batch). Press **F6** to watch, then **Esc** to return. **Ctrl+Z** undoes the entire batch.

## Keep a copy and share your movie

Opening **MoonCut.html** directly keeps workspace saves in this browser. The [local server](doc/guide.md#start-with-codex) saves projects in [workspace folders on disk](doc/guide.md#where-the-artwork-lives).

- **To work on a series**, put its projects in one [workspace](doc/guide.md#switch-workspaces). Choose **… → Save to workspace** to save your movie, or **Save as…** for a separate version. Click the project name at the top left to open another movie or start a new one with the same assets.
- **To download a copy**, press **Ctrl+P** to open **Publish** and choose **Project Export**. The `.mooncut` file keeps your scenes, artwork, and sound together. Reopen it with **New → Open project**.
- **To keep just one shot**, open **Scenes** and choose **… → Save scene** under its thumbnail. You’ll get a separate editable `.mooncut` file.
- **To send the movie to someone**, choose **Publish → Video · WebM**. Keep the tab open and visible until the video downloads.
- **To save a picture**, pause on your favorite moment and choose **Publish → Current frame · PNG**.

## Desktop app

**[MoonCut for desktop](doc/desktop.md)** opens the editor in its own window, starts and stops the local server for you, and keeps a separate workspace by default. The [build guide](doc/desktop.md#build-a-release) covers Linux x64, Windows x64 and Intel Macs.

MoonCut [checks GitHub for updates](doc/desktop.md#updates-and-privacy) on the first launch each day. Choose **… → Check for updates** to turn off daily checks or check manually.

Click the logo or choose **… → About MoonCut** for the version, MoonTools links and contributors. Click the sky to replay the jump. The links open in a new browser tab. In the desktop app, click a link to copy it.

## Keep these keys handy

| Key | What it does |
| --- | --- |
| **F5** | Play or pause the current scene. |
| **F6** | Play the whole movie from the beginning. |
| **Ctrl+S** | Update the project in its workspace. Give an untitled project a name on its first save. |
| **Ctrl+P** | Open **Publish**. Choose **Project Export** for an editable copy or **Video · WebM** for the finished movie. |
| **A** / **T** | Open **Assets** or toggle the **Timeline**. |
| **@** | Find a layer by name while writing a direction. |

On a Mac, **Command+S** and **Command+P** work too. Open **… → Commands & shortcuts** in MoonCut for a reminder or [see the editing shortcuts](doc/guide.md#editing-shortcuts).
