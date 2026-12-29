# Prompts to try in Mooncut

[Mooncut](../README.md) · [Full guide](guide.md) · [Keyboard shortcuts](guide.md#playback-and-project-shortcuts)

Start with the part you can picture. What should the audience expect? What should surprise them? You can give Mooncut the whole idea in one sentence, watch it, then direct the moment that needs work.

| Try this | Start with | What you’ll practice |
| --- | --- | --- |
| [Pip and the spotlight](#pip-and-the-spotlight) | An editable stage and a mouse | Turn a repeated action into a joke. |
| [The late wave](#the-late-wave) | **Wave goodbye** demo | Make a reaction follow a moving cue. |
| [Grandma and Santa](#grandma-and-santa) | Two actors and a rocking chair | Direct three readings, time an interruption and hold for a laugh. |
| [The last beat](#the-last-beat) | Pip and a recording | Time a dance to the music, then let the music surprise the dancer. |
| [The nervous title](#the-nervous-title) | A blank scene | Build a whole shot from one direction. |
| [Fade a caption in every scene](#fade-a-caption-in-every-scene) | A title and two copies of the scene | Save a reusable command and batch it offline. |

**Where to type.** Put movement and staging directions in the prompt under the picture. Choose [Codex](guide.md#start-with-codex) or [another AI director](guide.md#how-directions-work) for open-ended requests. Type **@** to insert an actual layer name. Put spoken words and delivery notes in [**Talk**](guide.md#give-an-actor-a-line). You can play the example files, use **Quick edits** and run the caption exercise offline.

## Pip and the spotlight

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: no-preference)" srcset="media/pip.webp">
    <img src="media/pip.png" width="768" alt="Pip, a little mouse in a bow tie, dodges a spotlight twice. On the third catch he dances, leaps and bows.">
  </picture>
</p>

**[Start with the cast](../Examples/Pip-starter.mooncut)** · **[Watch the finished take](../Examples/Pip-and-the-Spotlight.mooncut)**

Choose **New → Pip starter scene** for Pip, a spotlight and a stage. Choose **New → Pip and the Spotlight** and press **F5** to watch the 12-second chase. Both open as editable copies, even offline.

### Give the director the joke

Open the starter and try this first.

> Have @Spotlight chase @Pip. The first two times the light catches him, he gets away. The third time he gets caught, he starts dancing.

See what the director does with that. If you already know how the joke should play, try a more specific version on a fresh copy of the starter.

> Keep this scene 12 seconds long. Let @Pip notice @Spotlight out of the corner of his eye. The light catches him at 1.5 seconds. He throws up his paws and scurries to the right. At 3.5 seconds it catches him again. He doubles back to center stage.
>
> At 6 seconds the light catches him a third time. Freeze them both for half a second. Now he sees the audience. Turn his gasp into a grin. Give him four side steps with alternating kicks, a big jump and a little bow. Bring up the @Encore stars for the dance. Keep the stage still.

Those two prompts give the director different amounts of freedom. The finished file is one way to stage the idea. Your take will vary.

### Try the whole edit offline

Want to see how much one direction can change? Choose **New → Pip starter scene**. Open [Pip-animation.json](../Examples/Pip-animation.json) in a text editor, copy the whole file and paste it into Mooncut’s prompt. Press **Enter**.

Mooncut reads the pasted edit locally. It adds the chase, expressions, footwork and bow across **17 layers** in a single step. Press **F6** to watch from the start, **Esc** to return, then click **Undo** and **Redo** to compare the two versions. This example uses the same reply format as [Use another chat](guide.md#how-directions-work).

### Direct just the punchline

In the finished project, press **T**. Click the frame number to jump to the moments below. Choose **All parts** and unfold **Pip** and **Head** to see how the eyes, ears and expression change.

| Frames at 30 fps | Look for |
| --- | --- |
| **45** and **105** | The light lines up with Pip. His paws go up both times, so we expect him to run again. |
| **180–194** | The third catch holds for exactly 15 frames. The audience gets half a second to guess what comes next. |
| **195–306** | Pip smiles and dances. The light stays put. |
| **313** and **335** | The jump peaks, then he bows. |

At frame **195**, choose **Start Region**. Go to **306** and choose **End Region**. Try one change.

> Have @Pip stand still for the first beat. Let his left ear start dancing all by itself. His right ear joins in, then the rest of him catches up. Keep the jump and bow where they are.

Press **F5** to check the edit or **Ctrl+Z** to try a different reading. Choose **Clear Region** before directing the whole shot again. For a different ending, save a copy with **… → Save as…** and try this.

> Make the scene 14 seconds long. Keep the first 12 seconds at their original pace. After the bow, @Pip steps away. @Spotlight takes a bow of its own by shrinking to a small pool at floor level, then opening back up. Pip applauds.

**Why count the catches in the prompt?** [Link reaction](guide.md#reactions) uses the first matching event. For a joke that changes on the third catch, describe the sequence or give the director the exact frames. A linked reaction works especially well for the next example.

## The late wave

Choose **New → Wave goodbye · rig demo**. Press **F5**, then **T**. Drag **Spaceship** 30 frames to the right and play again. The bear waits because the wave is linked to the flyby.

**Quick edits, offline.** Send these one at a time.

- Make the spaceship bigger.
- Make the saucer gold.
- Hide the night sky.

**AI director.** Give the bear stage fright.

> As @Spaceship passes, have @Bear lift a paw, hesitate, then wave twice as fast to catch up. Let the eyes lead the head. Keep the wave linked to the ship and keep the ship on its path.

Move the ship again to test the timing. If you want a specific change, use **Timeline → All parts** and click the green reaction strip for **Right hand**. Adjust the delay or the angle of one wave.

## Grandma and Santa

1. Start a blank scene. Set **… → Scene length** to 15 seconds. Leave the playhead at the start.
2. Open **Assets → Rigs** and click **Rocking chair**. Switch to **Actors**, click **Grandma** and **Santa 404**, then choose **Done**.
3. Open **Timeline**. Drag the right edge of each actor’s one-second bar to the end of the shot. You can also focus a trim handle and press **End**.
4. Place Grandma in the chair and Santa beside her. Drag Grandma’s six-dot handle onto the center of the chair’s row. Now she rides with the chair when it rocks.

**Give each actor a line.** Put the playhead near the suggested time, click the speaker and choose **Talk**. With [OpenAI Sound](guide.md#direct-a-performance-with-openai-sound), put the last two columns in separate fields. Use **Sample** to pick a voice, **Generate** to hear the line and **Add line** to place it. Save a [voice preset](guide.md#save-a-voice-preset) for Santa so the third line sounds like the same person.

| Start | Speaker | Dialogue | Acting direction |
| --- | --- | --- | --- |
| 1 s | Santa | For some reason Grandma is rocking. | Give a grave eyewitness account. Say “rocking” as if it’s the strangest thing you’ve ever seen. |
| 5 s | Grandma | It’s a rocking chair, dear. | Warm, patient, almost asleep. Take your time getting to “dear.” |
| 9 s | Santa | I know. I unplugged it. | Sound offended on “I know.” Wait a beat. Admit the rest in a whisper. |

Before adding Grandma’s line, change only her **Acting direction** to “You’ve waited all week to deliver this line. Really sell ‘rocking chair.’” Click **Generate** and compare both readings in the take list. To hear another reading with unchanged settings, choose **New take**. For a local performance, choose **Kokoro · local** and use **Emphasis** or **+ Pause**. You can also perform the lines yourself with **Use recording…**.

**Now direct the picture.** Play the exchange. Drag the microphone clips until the pauses feel right. To try an interruption, start Grandma’s line just before Santa finishes his. For a close-up, open **Edit line** on Santa’s last clip and raise **Camera zoom** to **150%**.

> Rock @Rocking chair gently with @Grandma seated in it. When @Santa 404 starts his last line, stop the chair mid-swing. Hold through the end of his line. Then let the chair finish one slow, perfectly ordinary swing. Keep all three voice clips in place.

The director gets clip timing and speaker names. To land a reaction on a particular word, listen for it yourself, [mark a region](guide.md#direct-one-moment) and ask for the reaction there.

**Already staged the shot by hand?** Clear the region and tell the director what you want to keep. Try this as the last pass.

> This is the scene I want. Keep the actors where I put them, the pauses exactly as long as they are and the voice clips untouched. Smooth out the chair’s changes of direction. Let Grandma’s head follow each turn a few frames late. Keep that last swing just a little too slow.

## The last beat

Choose **New → Pip and the Spotlight**. Open **Scenes → Soundtrack** and add a recording with a clear pulse. Drag the mint window in **Full song** to a good passage. Choose **Play mix**, set the volume and click **Apply**. Return to the editor and mark frames **195–306**.

> Use the detected music hits in this region. On each hit, raise @Spotlight from 60% opacity to full brightness, then settle back to 60% before the next hit. Have @Pip alternate left and right kicks. On the very last hit, let the light pulse alone. Pip stays perfectly still.

Mooncut sends [detected beat frames](guide.md#time-a-move-to-the-music) to the director. If you change the passage later, ask for the timing again. If there are no clear hits, pick a stronger passage or specify the frames.

**Try a channel change.** Clear the region. In **Scenes**, duplicate the shot and choose **No transition → Static** under the first thumbnail. Set **267 ms** and **Static volume** to **20%**, then **Apply**. Press **F6**. The two 12-second shots now run **23.73 seconds** with an eight-frame overlap. A [movie soundtrack](guide.md#play-music-across-scenes) keeps its place across the cut. Choose a long enough recording or enable **Loop to end** for the extra shot.

For a song that needs to dip under one voice, put it on a [scene audio layer](guide.md#lower-music-under-dialogue) instead. Cut on either side of the line with **S**. Lower the middle piece’s **Segment volume** to **0.25** and leave **Apply to all segments** unchecked.

## The nervous title

Choose **New → Blank video** and an AI director. Try giving the director the job of building the props and deciding how long the shot needs.

> Make a title card that’s afraid of heights. Spell “UP” with two separate text layers on a high ledge. The U looks over the edge and backs away. The P hops off, floats back up on a small red balloon and offers the string to the U. Finish with both letters drifting up together. Use simple shapes, keep the letters readable and choose the length and pacing of the scene.

Then try a revision that protects the parts you like.

> Keep the ledge, colors and final pose. Just before the P jumps, have the U lean in as if to stop it. Let the U arrive three frames too late.

## Fade a caption in every scene

This exercise works offline. It also shows how to turn a direction into a button you can reuse on a different movie.

1. Start a blank video. Use **+ → Add text** to add a caption. In **Scenes**, use **… → Duplicate scene** twice, then click a thumbnail to return to the editor.
2. Press **T** and select the caption’s clip. Choose **Commands → New command**, name it **Soft captions** and select **All scenes**.
3. In the first step, enter `Fade in the segment %segment% over 9 frames`.
4. Choose **Add step** and enter `Fade out the segment %segment% over 15 frames`.
5. Choose **Save command**. The preview should show the caption’s name and frame range in place of `%segment%`. Choose **Run on 3 scenes**. Press **F6** to watch, then **Esc** to return. **Ctrl+Z** undoes all six fades together.

<img src="media/soft-captions.png" width="350" alt="Soft captions preview with All scenes (3) selected. Fade in over 9 frames and out over 15 on the Title segment, frames 0–149.">

The [macro](guide.md#save-a-direction) `%segment%` picks the matching layer’s clip at each scene’s playhead. You can change the words on each caption while keeping the layer names the same. For a one-off fade, select the clip and choose **Commands → Fade in segment** or **Fade out segment**.

Once you like the timing, try [**Commands → Smooth & enhance**](guide.md#run-a-batch) with an AI director. Preview one scene first, undo the trial, then run it across the movie. Save with **Ctrl+S**. For an editable copy you can send to a friend, use **Ctrl+P → Project Export**.
