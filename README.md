# Mooncut

**Turn your drawings and photos into short animated movies, right in your browser.** Drag your cast into place, type a change in plain English, and press Play. Add sound, put your scenes in order, and send the finished movie to a friend.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: no-preference)" srcset="doc/media/northern-lights.webp">
    <img src="doc/media/northern-lights.png" width="640" alt="A bear follows a golden spaceship with its eyes and waves as it flies over a lake under the northern lights.">
  </picture>
</p>

**[Download Mooncut and the examples](https://github.com/hazlema/mooncut/archive/refs/heads/main.zip)** · [Full guide](doc/guide.md) · [Roadmap](doc/roadmap.md)

Unzip the download, open the folder, and double-click **Mooncut.html**. You can make the cartoon above entirely offline, with nothing to install and no account to set up.

Use [**Commands**](doc/guide.md#quick-commands) above the chat box to save a favorite direction, fade a clip in or out, or ask your AI director to smooth every scene in a movie.

## Make the bear wait

Choose **New → Wave goodbye · rig demo** and press **Play**. Watch the bear’s eyes as the spaceship goes by. The ship is the bear’s cue to wave. What happens if the ship is late?

![Mooncut with the purple spaceship selected and “Make the spaceship bigger” typed below the picture.](doc/media/wave-goodbye.png)

1. **Make the ship bigger.** Pause while the ship is in view. With **Quick edits** selected below the picture, type “Make the spaceship bigger” and press **Enter**.
2. **Delay the flyby.** Click **Timeline** and drag the [purple bar beside **Spaceship**](doc/media/timeline.png) a little to the right. Play from the start. The bear waits to wave, even though you only moved the ship. Click **Timeline** again to go back.
3. **Give the ship a new paint job.** Type “Make the saucer gold” and press **Enter**. Try swapping “gold” for your favorite color.
4. **Bring out the northern lights.** Type “Hide the night sky” and press **Enter** to clear the original sky. Choose **Assets → Backgrounds**, click **Aurora Lake**, then **Done**. Press **Play** to see the lights move across the water.

![Six of Mooncut’s 15 animated backgrounds, including Aurora Lake in the top left and Midnight Run in the bottom right.](doc/media/backgrounds.png)

**Save your version** with **Export → Editable project**. To open the version shown at the top, choose **New → Open project** and pick [Northern-Lights.mooncut](Examples/Northern-Lights.mooncut) from the **Examples** folder.

## What will you make next?

- **A talking character.** Choose **Assets → Actors** to add a [Unit 404 character](Examples/Actors/), Bear or Grandma. Choose **Done → Talk** to use a recording, the [local Kokoro pack](doc/guide.md#local-speech-and-recordings) or [OpenAI Sound through Codex](doc/guide.md#direct-a-performance-with-openai-sound). To try a finished take, choose **New → Talking Bear · voice demo** and press Play. The [example movie](Examples/Talking-Bear.mooncut) includes the audio.
- **A birthday greeting.** Choose **New → Photo slideshow** and pick up to 20 photos. Mooncut adds gentle zooms and fades. Use **+ → Add text** for the birthday message, then drag it into place.
- **A cartoon with a recurring cast.** Drop your artwork onto the picture. Mooncut keeps it in **Assets** for the next scene. You can even [give a drawing moving parts](doc/guide.md#rig-an-svg-once-and-reuse-it) so a lamp bends at the elbow or a character turns its head.
- **A story with sound.** Pause where the door should slam, then drop in a sound file. Drag the highlight in **Full song** to [choose the part you want](doc/guide.md#choose-part-of-a-song). For [music across scenes](doc/guide.md#play-music-across-scenes), open **Scenes → Soundtrack** and choose a song once. Click **Play mix** to set the volume against dialogue.

Open **Scenes** to add another shot, drag scenes into order, and choose **Play movie** to watch them together. Try [Three-Scenes.mooncut](Examples/Three-Scenes.mooncut) and click **No transition** under the postcard. [Dissolve into the night sky](doc/guide.md#add-a-scene-transition) or switch channels with a burst of TV static.

![The Scenes view shows an animated postcard, a shooting star, and Grandma by the fireplace, ready to play as one 25-second movie.](doc/media/scenes.png)

## Keep a copy and share your movie

- **To edit again later**, choose **Export → Editable project** before you close the tab. The `.mooncut` file keeps your scenes, artwork, and sound together. Reopen it with **New → Open project**.
- **To keep just one shot**, open **Scenes** and choose **… → Save scene** under its thumbnail. You’ll get a separate editable `.mooncut` file.
- **To send the movie to someone**, choose **Export → Video · WebM**. Keep the tab open and visible until the video downloads.
- **To save a picture**, pause on your favorite moment and choose **Export → Current frame · PNG**.

## Give more detailed directions

**Quick edits** handles simple changes to size, color, and movement. For more elaborate directions, you can [choose an AI assistant](doc/guide.md#how-directions-work) or [connect Codex](doc/guide.md#start-with-codex). Try giving the bear a little stage fright.

> Have the bear start to wave, hesitate, then wave twice as fast to catch up with the spaceship.

You can adjust the result by hand or undo the whole change at once. Need a pilot for that spaceship? Open **Assets → New asset → Generate asset** to [describe a new character](doc/guide.md#generate-a-drawing) and choose which parts you want to move.

The [full Mooncut guide](doc/guide.md) also covers organizing artwork for a series, fine-tuning movements, and setting up the optional local server.
