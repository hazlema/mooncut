# MoonCut

**Put your cast on the stage. Say what happens. MoonCut animates it.**

[Quick access](#quick-access) · [Keyboard shortcuts](#playback-and-project-shortcuts) · [Prompts to try](prompts.md) · [Voices](#give-an-actor-a-line) · [Batch commands](#run-a-batch) · [Music](#play-music-across-scenes) · [Transitions](#add-a-scene-transition) · [Saving](#switch-workspaces)

**Want to see what a direction can do?** Choose **New → [Pip and the Spotlight](../Examples/Pip-and-the-Spotlight.mooncut)** and press **F5**. Watch what happens the third time the light catches Pip. [Direct your own version](prompts.md#pip-and-the-spotlight) or follow the steps below to build a movie from scratch.

## Quick access

The top left shows **default / Untitled / Scene 1** on first launch. Click the workspace, project or scene name to switch it. **Scenes** opens the same grid as the scene name. Click a thumbnail to open the shot and return to the editor. The **…** beside the scene number opens the project menu, including **Commands & shortcuts**.

| What you want to do | Where to go |
| --- | --- |
| Bring back a character or prop | Press **A** and choose **Recently used**. Other tabs filter by **Backgrounds**, **Actors**, **Rigs**, **Props**, **Audio** or **Other**. |
| Add something new | Drop a file on the canvas or use **+** under the prompt for media, actors, backgrounds, text and shapes. **Rig** is next to it. |
| Get the controls for one thing | Click the artwork or its timeline row. The buttons above the prompt change with your selection. Try **Talk** on an actor, **Edit line** on dialogue, **Arrange** on a drawing or **Mute** on music. |
| Tell the director which part you mean | Type **@** in the prompt or a command step. Start typing a name, use **↑ / ↓** and press **Enter** or **Tab**. For an ear or hand, switch to **Timeline → All parts** first. |
| Reuse a direction | Open [**Commands**](#quick-commands) above the prompt. Preview a fade, smooth one scene or run saved steps across the movie. |
| Find a previous direction | Click the conversation button beside **@**. **T** opens the timeline and full conversation together. Press it again to return to Canvas. |

The director button under the prompt tells you what will handle your words. **Quick edits** works offline for simple changes like “Make the spaceship bigger.” **Commands** is where you save or run repeatable steps. For a chase, a change of expression or a sequence of gestures, [choose an AI director](#how-directions-work).

## Choose which layers to see

**Scene** is the default. It shows whole drawings, groups, standalone layers and audio. If Grandma rides in a rocking chair, her row sits under the chair. Animate the chair to move them together or select Grandma to move her on her own. Use the arrow beside the chair to fold them into one row.

Choose **All parts** for individual joints, shapes and mouth poses. To find a particular piece, click it on the canvas and choose **All parts**. MoonCut opens the folders leading to that piece. Each view remembers which groups you folded while you work. Switching views keeps your playhead, zoom, region and undo history.

## Switch workspaces

Think of a workspace as a TV series. Each episode can be its own **project** with its own scenes, timing, dialogue and soundtrack. All the projects in a workspace share its asset library. The optional **Episodes** folders in Assets organize artwork and recordings separately from your project files.

1. Click the **workspace name** at the top left to see your folders, project counts and asset counts. Choose a workspace to browse its projects, or choose **New workspace**. The pencil edits a workspace’s description.
2. Choose **New project** for a blank movie. Use **… → Save to workspace** to name an untitled project or save your changes to its file. **… → Save as…** creates a separate project and takes you into that copy. Renaming the movie and saving under a new name also leaves the original intact.
3. Click the **project name** at the top left to open another movie in this workspace. On narrow screens use **… → Workspace projects…**. Choose **Save and switch** to keep your latest edits, **Don’t save** to leave the saved file alone, or **Cancel** to stay in the current movie.

MoonCut starts in **default** and reopens the last project saved there. Press **Ctrl+S** before closing the app. Opening **MoonCut.html** directly saves in this browser. Running the local server saves to [workspace folders on disk](#where-the-artwork-lives). Draft prompts, chat and undo history last only while that movie is open. **Publish → Project Export** downloads a separate editable copy.

## Playback and project shortcuts

These four shortcuts work in the editor, including while you’re typing a direction, and in the **Scenes** grid.

| Shortcut | Action |
| --- | --- |
| **F5** | Play or pause the current scene. From Scenes, return to the editor and play the selected scene. |
| **F6** | Play all scenes from the beginning. Press Escape to return to the editor or the scene grid. |
| **Ctrl+S** | Save the current project in its workspace, including every scene. MoonCut asks for a name on the first save of an untitled movie. |
| **Ctrl+P** | Open Publish. Use the arrow keys and Enter to choose an option. |

On a Mac, **Command+S** and **Command+P** also work. Inside the SVG rig editor, **Ctrl+S** saves the rig. In **Publish**, choose **Project Export** for a portable `.mooncut` file.

### Editing shortcuts

Click the canvas or timeline before using single-letter shortcuts. While you’re typing, **S** just types an “s”.

| Shortcut | Where it works | Action |
| --- | --- | --- |
| **A** / **T** | Editor | Open Assets / toggle Timeline. |
| **Space** | Canvas or timeline | Play or pause the scene. |
| **F** / **Esc** | Preview | Expand the preview / return to editing. |
| **← / →** · **Home / End** | Editor | Step one frame / jump to the first or last frame. |
| **Ctrl+Z** / **Ctrl+Shift+Z** | Editor | Undo / redo, including a whole batch. |
| **Ctrl+G** | Editor | Open **Group layers**. Ctrl-click layer names first to select several. |
| **S** or **Ctrl+B** | Timeline | Cut the selected segment at the playhead. |
| **Delete** or **Backspace** | Timeline | Remove just the selected segment. |
| **Shift+Delete** | Timeline | Delete the entire layer, including its other segments. |
| **Alt+← / →** | Timeline / Scenes | Nudge a clip one frame / reorder a focused thumbnail by one slot. |
| **← / →** · **Shift+← / →** | Focused trim handle or **Full song** waveform | Adjust by one frame / one second. |
| **@** · **↑ / ↓** · **Enter** or **Tab** | Prompt or command step | Find a layer, highlight it and insert its name. **Esc** dismisses the list. |
| **Enter** / **Shift+Enter** | Prompt | Send the direction / start a new line. |
| **Ctrl+Enter** | Talk | Activate **Generate** or **Preview** for the line. Generation uses the chosen engine. |

For precision with the mouse, **Alt-drag** a pinned part to turn it at the playhead, **Shift-drag** a hand or foot to pose two connected joints, or hold **Ctrl** while dragging to turn off edge snapping. **Esc** cancels a drag.

## Build a movie from scenes

Choose **New → [Three Scenes](../Examples/Three-Scenes.mooncut)** and press **F6** to watch the whole movie. It starts with a postcard, cuts to a shooting star, then ends by the fireplace. Choose **Scenes → Scene 3** to adjust the rocking chair, then export all 25 seconds.

1. Make your first shot. Choose **Scenes → New scene** to add a blank five-second scene at the end. Its thumbnail gets the **Editing** marker. Choose **Done** to return to the canvas.
2. Open **Scenes** and click or tap a thumbnail to load that scene and close the grid. Pressing **Enter** on a focused thumbnail does the same. Each scene has its own playhead, layers, timeline, drafts and undo history. The scenes share your asset library.
3. Drag a thumbnail to another slot to change the movie order. On a touchscreen, drag the six dots under the thumbnail to move between rows. With a thumbnail focused, **Alt + ← / →** moves it one slot. The numbers follow the new order.
4. Use the green **Play** button, **F5** or **Space** to play and pause the current scene. Click **All** beside Play or press **F6** to preview the movie from the first scene. Press **Escape** to return to your editing frame. If you opened the preview from **Scenes**, Escape takes you back to the grid.
5. Press **Ctrl+S** in the editor or grid to save the whole movie. To take an editable `.mooncut` file elsewhere, choose **Publish → Project Export**. **New → Open project** restores its scenes, order, timing and media. **Publish → Video · WebM** records the entire movie from the first scene. **Current frame · PNG** saves just the frame you are viewing.

Open **…** under any thumbnail to work with that scene.

- **Save scene** downloads just that shot as an editable `.mooncut` file. It keeps the artwork, local sound layers, animation and playhead. Transitions and the [soundtrack](#play-music-across-scenes) stay with the movie. Choose **New → Open project** to open the saved scene on its own.
- **Duplicate scene** puts a copy right after the original and selects it at the same frame. Choose **Done** to edit the copy independently. The two shots have a straight cut between them. Any transition into the following shot stays with that shot.
- **Delete scene** asks for confirmation. Deleting the only scene leaves a blank Scene 1. The original assets stay in the library.

Timeline edits, individual directions and length changes apply to the active scene. To repeat a direction across the movie, [run a batch](#run-a-batch). Conversation, drafts and undo history stay with the original when you duplicate a scene. They last for this editing session. Save your project before starting a new video or closing the tab.

### Add a scene transition

Open **Scenes** and click **No transition** under the shot you’re leaving. The preview shows how it leads into the next shot. Try a few effects before you click **Apply**.

| Effect | Starting length | What happens |
| --- | --- | --- |
| No transition | 0 | Cut straight to the next shot. |
| Static | 33 ms | A single frame of TV snow with a matching hiss. Try 100 ms for a longer burst. |
| Dissolve | 2 seconds | The first picture fades away as the next appears. |
| Wipe | 0.5 seconds | The next picture sweeps across the screen. Choose right, left, up or down. |

Type a **Length** or use **−** and **+** to change it one frame at a time. MoonCut rounds to the nearest frame at 30 frames per second. Drag the preview slider to see a single frame or press play to watch the change.

For **Static**, drag **Static volume** to adjust the hiss for this transition. It starts at **50%**. Set it to **0%** for silent snow. Press play to hear the effect with any movie soundtrack, then click **Apply** and choose **Play movie** to hear the scene sounds crossfade too. The exported video uses the saved level even if you mute the preview.

The two shots overlap for the length of the effect. A two-second dissolve between two five-second scenes makes an eight-second movie. The original scenes stay intact. **Movie** shows the new running time before you apply the change.

Click the effect name to adjust it or choose **No transition** to remove it. When you reorder shots, transitions stay in their slots. MoonCut shortens an effect if needed to fit the scenes on either side.

**Try a channel change.** In [Three Scenes](../Examples/Three-Scenes.mooncut), choose **Static** under Scene 1. Set **Length** to **267 ms** and **Static volume** to **20%**. That gives you eight frames of snow. Under Scene 2, try a one-second **Dissolve** into the fireplace. Apply both changes and check the total. The original **0:25** now reads **0:23.73**. Press **F6** to compare the abrupt switch with the softer ending. If a word disappears into the overlap, move the voice clip earlier or shorten the transition.

## Move, resize and rotate artwork

Click a drawing in **Canvas** or **Timeline** to see its four corner handles. Drag the artwork to move it. Drag any corner to resize it proportionally while the opposite corner stays put. The size appears in video pixels as you drag. Press **Escape** to cancel or **Ctrl Z** to undo the whole drag. For finer control, focus a handle and use the arrow keys. Hold **Shift** for larger steps.

Drag the **round arrow** to rotate the selection. A dot marks the pivot and the angle appears beside the handle. Hold **Shift** to snap to 15° increments. With the round handle focused, use the left and right arrows for 1° adjustments or **Shift + arrows** for 15° steps. The handle moves to another edge when space is tight.

Clicking any part of a rig gives you handles for the whole drawing. Rotation uses the drawing’s pivot if you placed one. Otherwise it turns around the center of the artwork. To turn a single pinned joint at the playhead, **Alt-drag** that part. Moving, resizing or rotating changes that copy throughout the scene. Your library drawing stays the same, and adding more files leaves your placement alone.

For example, tilting the rocking chair by 35° preserves its 10° rocking motion on either side. For drawings with joint limits, use **Edit → Timing & placement → Drawing tilt** on the top layer to enter the tilt separately from the joint’s rotation. **Reset angle** on the SVG drawing clears that tilt and keeps its animated rocking.

When you move a drawing or drag a corner, nearby edges snap to the video frame. A mint line appears along each aligned edge while you drag. Move farther to release it, or hold **Ctrl** or **Command** to place the drawing freely. The middle of the canvas stays free of snap points.

To use an image as a background, right-click it or select it and choose **Arrange → Fill canvas**. MoonCut centers the image and scales it proportionally to cover the frame at the current playhead. Excess artwork extends beyond the frame, so you can drag it to adjust the crop. Choose **Arrange → Send to back** to put the background behind your other drawings.

## Motion Designer

Open **Timeline** with **T**, select one unlocked drawing or clip, then click **Motion Designer** beside **All parts**. For a limb or joint, switch to **All parts** and select it before starting. The other layers keep playing, but you can only grab the selected drawing. Their saved locks stay intact.

Try a three-point flight. Move the drawing at frame 0, scrub to 60 and drag it higher, then scrub to 120 and drag it down. Select the middle point and choose **Smooth**. Pull the gold handles to shape the arc. Press **Space** to watch it without guides.

- **Position** traces the pivot. Each white dot represents one frame. Wide gaps mean faster motion. Drag a point to move it, double-click the path to insert a key or use **Add key** for a precise frame. The arrows beside the frame number step between keys, including overlapping points.
- **Keep points in frame** limits position drags and coordinate edits to the visible frame. Turn it off to stage an entrance or exit. Existing offscreen keys stay where they are. Select one on the timeline and drag the gold arrow at the edge, or click **Bring into frame** to move its pivot just inside the nearest edge. The artwork and Bézier handles can still extend past the frame.
- **Nearby keys** keeps three position keys before and three after the playhead bright by default, plus the current key. Slide from 1 to 10 per side or click **All** for the full path. Distant passes fade and ignore clicks, even where the path crosses itself. Clear **Fade distant keys** to hide those passes entirely. Use the timeline to jump to any key.
- **Smooth** links the handles. **Corner** lets you adjust them separately. **Straight** straightens the adjoining path segments. **To next key** controls acceleration on the outgoing segment. Timeline diamonds retime just the selected property. **Delete** removes its key at the playhead.
- **Rotation** turns around the pivot. Hold **Shift** for 15° steps. A pinned joint uses **Joint angle** and retains its pin and rotation limits. For **Scale**, drag the square handle. For **Opacity**, drag vertically or type a value between 0 and 1.
- The graphs show the resulting motion, including parents, fades and reactions. Number fields edit the layer’s own keys, before those effects. **Edit reaction** changes the selected part’s event and relative keys. **Onion skin** shows earlier poses in purple and later ones in mint.
- **Convert to keyframes** replaces a bounce, float, slide, spin or zoom preset with fitted editable keys. MoonCut leaves the preset intact if the conversion would exceed the property limits or the 240-key budget. **Ctrl+Z** undoes a conversion or a drag.

**Done**, **Escape** or hiding the timeline ends the session. Edits are already in your scene. Outside the designer, dragging the drawing still moves the whole path. Use this version of MoonCut or newer to reopen projects with Bézier handles or timing curves.

## Reuse assets across episodes

Open **Assets** in the header or press **A** outside a text field. MoonCut starts in the **default** workspace. Search by name, type or episode. Click a thumbnail to insert a fresh layer, or type a search and press Enter for the first match. Click more thumbnails, including the same one again, without losing your place. The check marks and counts show what you added during this visit.

Choose **Done** or press Escape to return to the canvas. Each drawing or sound gets its own layer and undo step. A rig comes in as one expandable layer with its pins, starting pose and editable parts. Animated backgrounds share the fixed layer behind your artwork.

Audio and actors start at the playhead. If it’s past frame zero, choose **Continue** to insert there, **Insert at 0:00** to start at the beginning of the scene without moving the playhead, or **Cancel** to go back. Check **Don’t show this warning again** before inserting to use the playhead automatically for future additions on this device.

New actors appear at the playhead for **30 frames** (one second), or until the scene ends if less time remains. In the timeline, drag the actor’s bar to move it or either edge to change how long the actor stays on screen. Voice clips keep their own timing, so extend the actor’s bar to cover longer lines.

Use the tabs above the thumbnails to filter the current folder. Your search stays in place as you switch tabs. With a tab focused, use the left and right arrow keys to switch, or Home and End to jump to the first or last tab.

- **All** shows every type of saved asset. Sort by **Most used**, newest first or name. Examples appear separately until you use one.
- **Recently used** shows the last assets you added to a scene, most recent first. Importing a file into the library alone leaves it out of this list.
- **Backgrounds** shows animated shaders. **Actors** shows characters that can talk. **Rigs** shows the other rigged SVGs.
- **Props** holds images and flat SVGs. **Audio** holds sound files. **Other** holds saved text, shapes and groups.

Choose which folders to browse in the sidebar.

- **All assets** includes every episode in the workspace.
- **Shared** holds artwork available in every episode of this workspace. Files added while browsing **All assets** go here too.
- Use **+** beside **Episodes** to create a folder such as **Pilot**. Select it to see its own assets alongside Shared. New imports now go to Pilot. Inside **Assets**, you can browse another workspace to borrow a drawing while keeping your movie open. Use the workspace name in the top bar to switch movies.

Drop files **on the canvas** to add them to the video and save them in the movie’s workspace. Drop files **inside Assets** or choose **New asset → Import files** to store them in the folder you’re browsing without changing the video. Reimporting the same artwork in the same folder keeps one entry. Adding it to a video again increments its use count.

To save artwork from an existing scene, select it and choose **Assets → New asset → Save selection**. For an SVG part, this saves the whole drawing with its rig. To create a rig, use **New asset → Rig an SVG** and choose **Save to Assets** in the rig editor. The browser returns to the saved drawing. Plain SVGs insert as a single image until you rig them.

Use the **…** beside a name to rename the entry, edit an SVG rig or remove the library copy. Saving a changed rig creates another version. Existing scenes and the original file you imported keep their own copies.

### Use an animated background

Open **Assets → Backgrounds** or **+ → Backgrounds**. Hover over a tile or focus it with the keyboard to see it move. Try **Context Window** or **Aurora Lake** from the 15 Unit 404 examples. Click to fill the scene, choose **Done** and press **Space**. Choosing a different background replaces the previous one in one undo step, keeping your actors, background settings and keyframes in place.

- Drop a Shadertoy or Unit 404 `.glsl` or `.frag` file on the canvas to use it immediately. Drop it inside Assets to save it for later. The library’s **… → Download .glsl** gives you the source. Each saved movie embeds a copy of every background it uses.
- Choose **Edit background** when the background is selected, or open its row in the timeline. Play or scrub the scene to check your artwork against it. Set **Speed** from 0× to 4× and **Opacity** to blend it with the base color. Some backgrounds set their own palette. Under **Animation**, set a speed or opacity keyframe at the preview frame. **Remove background** restores the solid fill.
- **React to** follows all audio by default, including the movie soundtrack. Pick **Movie soundtrack**, a particular sound layer or **Nothing** to narrow the response. The response follows the selected passage, timing, cuts, volume and mutes. Muting preview sound leaves the animation and exported audio intact. Sound affects playback speed for Shadertoy backgrounds. Unit 404 backgrounds can also react directly to loudness, even at zero speed.
- The lighter preview setting reduces shader resolution during playback. Paused frames, PNGs and movie exports use full resolution. Animated backgrounds need WebGL. If unavailable, the project opens with a solid fill so you can edit it or remove the background.

### Paste a shader

1. Copy the whole **Image** tab in Shadertoy. Open **Assets → Backgrounds** and paste with **Ctrl V** or **Command V**. You can also choose **Paste shader** there or under **New asset**. The editor runs the preview locally. No model request is involved.
2. Edit the code if needed. **Preview shader** or **Ctrl / Command Enter** checks changes before saving. Errors refer to lines in the pasted source.
3. Give it a name. **Save & use** fills the current scene and saves the source to the selected asset folder. **Save to Assets** keeps the scene unchanged.

MoonCut supports self-contained Shadertoy Image passes with `void mainImage(out vec4 fragColor, in vec2 fragCoord)`. It supplies `iResolution`, `iTime`, `iGlobalTime`, `iFrame`, `iTimeDelta`, `iFrameRate` and a centered, unpressed `iMouse`. Speed and audio response drive the shader clock. The shader supplies RGB, and the layer’s opacity blends it over the base color. For effects that need WebGL 2, use a browser with graphics acceleration enabled.

Use a single pass up to 32 KB. Simple single-line `#define` expressions and separate fixed loops up to 128 steps each (256 total) are supported. Copy any required helper functions into the same source. Channel textures, external files, feedback buffers, audio textures, video and multiple passes are unsupported.

### Share a folder of backgrounds

With the local server, put `.glsl` or `.frag` files directly in [Backgrounds/](../Backgrounds/README.md) beside **MoonCut.html**. Reopen **Assets → Backgrounds** or click the refresh arrow beside **Backgrounds/** to see new or changed files without rebuilding. The **Backgrounds folder** section is available across workspaces and episodes. Identical files already visible in your library appear once.

Selecting a folder file leaves the original in place and copies its source into the scene. **Recently used** remembers that version while it remains in the folder. To update a scene after editing the file, refresh and select it again. Removing a file leaves saved movies intact. Opening the standalone HTML supports pasting and file drops. Folder scanning requires the local server.

### Generate a background

Choose **Assets → New asset → Generate background**. Try “A dark pine forest in silhouette. Let warm fireflies drift between the trunks and glow more brightly when someone speaks. Keep the center quiet for my characters.” Attach up to four optional references for the look. Generation can take a few minutes. The generator sends the background instructions, description and chosen references to the selected model. Your movie and soundtrack stay local.

Use **Test audio response** to simulate a pulse in the preview. Give the result a name and choose **Save & use** to put it in this scene, or **Save to Assets** to keep it for later. If a retry fails, the last working preview is still available. With **Another chat**, copy the prompt and paste back the GLSL or JSON reply, then choose **Preview background**.

For the Unit 404 format, see [Context-Window.glsl](../Examples/Backgrounds/Context-Window.glsl). MoonCut expects a self-contained WebGL 1 function `vec3 bg(vec2 p, float t, float lvl, vec3 a, vec3 b)` up to 32 KB. Coordinates are centered with positive Y up, `t` is scene animation time, `lvl` is smoothed loudness from 0 to 1, and `a` and `b` are the palette. MoonCut provides `hash(vec2)`, `rot(float)` and `line(float,float)`. Use short, separate loops such as `for(int i=0;i<6;i++)`. Omit main, uniforms, directives and textures.

### Generate a drawing

1. In the destination workspace and episode, choose **New asset → Generate asset**. Describe one drawing and name the pieces you want to move. Try “A mint-green desk fan with three orange blades and a brass hub, seen from the front. Keep the blades together so I can spin them.”
2. Optionally choose **Add reference images**, drop files on the generator or paste a screenshot. Attach up to four images. Use the numbers in your prompt, for example “Use image 1 for the shape and image 2 for the colors.” Click **×** to remove a reference. The remaining images are renumbered.
3. Choose the model and click **Generate**. The local server sends the drawing instructions, your description and the attached image copies to Codex or your configured model. Generation uses the selected provider’s account and limits. **Browser AI** runs on the device when supported. If a model cannot use images, choose another model or remove the references.
4. Generation can take a few minutes. The clock beside **Stop** shows elapsed time. **Stop** or Escape cancels the request. After a cancellation, timeout or failed attempt, the description, references and last preview stay available for another try.
5. Check the preview and part count, then give the drawing a name. Edit the description or change the references and choose **Generate again** for another version.
6. Choose **Save to Assets** for a plain SVG, or **Rig drawing** to place joints and pins first. Cancelling the rig editor returns to the draft with its references. Saving returns to the library. Click the new thumbnail when you want to insert it into the scene.

Reference images are temporary. MoonCut prepares a still PNG of each image, up to 1,024 pixels on its longest side. Original filenames, metadata and SVG rig instructions stay out of the request. References are cleared when you return to Assets. Only the generated drawing is saved.

For the standalone HTML without a connected model, choose **Another chat**. **Copy prompt** copies text only. Paste it into your preferred chat and attach the reference images there in the same order. Paste the SVG or JSON reply into MoonCut and click **Preview SVG**. MoonCut checks the drawing before you save. Use a static, self-contained SVG with a viewBox, named groups, simple shapes and presentation attributes.

### Where the artwork lives

With the local server, each project is a named `.mooncut` file at the root of its workspace, alongside the asset folders. An existing **Workspaces** folder keeps its original capitalization. New installations use **workspaces**.

```text
workspaces/
  .mooncut-library.json
  default/
    Pilot.mooncut
    Second episode.mooncut
    Assets/
    Episodes/
      Pilot/
        Assets/
```

You can also copy a project into a workspace folder and reopen the project list. MoonCut shows it by filename, even if the original title was “Untitled”. Older numbered saves still open in place. Use **Save as…** to give one a new filename while keeping the old version. Import library assets through MoonCut. When backing up, keep the whole workspace tree, including its hidden `.mooncut-library.json` catalog. If a managed asset goes missing, import the same file into its folder again to restore it.

Opening **MoonCut.html** directly uses this browser’s local storage. This library is separate from the server’s Workspaces folder. Clearing browser data can erase it. **Publish → Project Export** embeds the media used in the video and remembers the workspace and episode when available. It opens even if the library is missing. Library files and thumbnails stay local.

## Try the fireplace scene

1. On a blank canvas, open **Assets**, click **Fireplace**, **Rocking chair** and **Grandma**, then click **Done**. You can also choose **Try example files** or drop the three saved SVGs from **Examples/Fireplace** together. Each drawing appears separately with its name. The names are editor controls and stay out of exports. After you position or animate the drawings, later imports leave your placements alone.
2. With Codex connected, choose **Use fireplace prompt**. The **15 s** beside Animate is the requested running time. Edit the direction as you like, then choose **Animate**.
3. Preview the result. Type a revision like “Slow down the rocking and hold the sign higher.” Open the conversation button beside **@** for past directions, replies and replay controls.
4. To change just the sign, click it on the canvas and choose **Timeline → All parts**. MoonCut selects **Hands and sign** under Grandma. Scrub to a frame, click the layer name, open **Animation** and set a keyframe. Return to Canvas to keep directing. The same scene, draft, playhead, selection, zoom and undo history carry across views.
5. Choose **Publish → Project Export** to keep the art and animation together, or **Publish → Video** for a WebM.

For the finished example offline, open **MoonCut.html** and choose **New → Fireside break · 15 s demo**. Press Space to play. The editable project is also in **Examples/Fireside-break.mooncut**. The standalone file supports manual editing, SVG rigging, Quick edits and export. To direct a new animation with Codex, use the local server below.

## Start with Codex

If the desktop app or local server can’t find a signed-in Codex CLI, it starts in **Quick edits** unless you’ve [configured another model](#alternative-model-server). Click **Set up Codex** beside **Commands** on a blank scene, or click **Quick edits** below the prompt. [Install the Codex CLI](https://developers.openai.com/codex/cli/) and run `codex login` in a terminal. A ChatGPT login needs no separate API key.

**Desktop app** — Save your work and reopen MoonCut. The app starts the server for you. Look for **Codex** under the prompt. See [desktop setup](desktop.md#workspaces-and-voices) if MoonCut can’t find the CLI.

**Browser with a local server** — Use Node 22 or later. Open a terminal in the folder containing **MoonCut.html** and start the server after signing in. If the server was already running, restart it and refresh the page.

```sh
npm start
```

You can also run `node server/server.mjs` directly. The server reads **MoonCut.html**, **workspaces/** (or an existing **Workspaces/**) and **Backgrounds/** from the project root.

Open [MoonCut](http://127.0.0.1:4318/) and look for **Codex** under the prompt. Leave the terminal open while editing, then use Ctrl C to stop the server. After rebuilding the editor, save your project and refresh the page. Restart the server if you update the server code or its settings. If your terminal cannot find Codex, set `MOONCUT_CODEX_BIN` to the absolute executable path. The CLI flags target Codex 0.179.0.

Try a direction like “Add a shooting star from the right edge to the left between frames 0 and 40, with a bright core and a fading tail.” Or choose **New → [Shooting Star](../Examples/Shooting-Star.mooncut)** to try a finished example. Drag the star down at frame 17, then ask “Make its trail gold and keep the same flight path.” Dragging shifts all 14 parts and their paths. Hold Alt while dragging to move a single part. Set the same **Drag group** name in any two visual layers to link them for dragging, or clear it to detach one.

The server listens only on the loopback address. Each direction runs `codex exec` in a fresh temporary directory with read-only sandboxing and an ephemeral session. It uses the saved login, skips the user config and disables shell, apps, plugins and hooks for that request. Animation directions include the current scene metadata and recent conversation. Drawing requests include the drawing instructions, description and any images you explicitly attach. MoonCut removes the temporary reference copies when the request finishes or is cancelled. Codex usage counts toward the signed-in account. Cancel stops a pending request. If the scene changes while Codex is working, MoonCut discards the stale edit. Errors leave the scene intact and the direction available to retry.

MoonCut allows **10 minutes per animation request** and **10 minutes per drawing** by default. The clock beside **Cancel** shows how long the director has been working. You can cancel and revise your prompt at any time. MoonCut never resends a request automatically.

For longer requests, start the server with `MOONCUT_EDIT_TIMEOUT_SECONDS=900 npm start` to give the director 15 minutes. Use `MOONCUT_ASSET_TIMEOUT_SECONDS` to change the drawing limit independently. Both settings accept whole seconds from 1 to 3600. Save your project and reload the editor after restarting the server. These limits do not change how long a scene plays.

**New** lets you start a blank video, make a photo slideshow or open a saved project. Under **Examples**, choose a project to open a fresh, editable copy in your current workspace. All ten examples work offline. Try **Pip starter scene** to direct the chase yourself or **Bear & Moon demo** to explore the original opening scene. The **…** beside the scene number opens the project menu for renaming, scene length, saving, opening and shortcuts.

## Try a sight gag

Choose **New → Wave goodbye · rig demo** and press Space. The bear follows a passing spaceship with its eyes, turns its head, raises an arm and waves. Open **Timeline** and drag the purple Spaceship clip one second (30 frames) to the right. Replay to see the reaction move with it. The same setup works with other actors and moving objects.

Choose **All parts** and find **Right hand** under **Bear → Right arm**. Click its thin green strip to change the wave’s delay or the rotation at each beat. With Codex selected, try “Have the bear wave twice as fast after the spaceship passes. Keep the ship on its current path.”

## Make a video

1. Choose **New → Photo slideshow** and select up to 20 photos. Each gets three seconds, a gentle push in and a fade. The order follows the browser’s file list.
2. Choose **+ → Add text**, enter a line of text and drag it into place. Double-click an object to edit it or use **Timeline** and click a layer name for color, timing and motion. Click the total time or choose **Scene length** in the project menu to retime the current scene.
3. Scrub to a cue, then import a sound. Pictures start at frame zero. Sound starts at the playhead.
4. Click **Publish → Video · WebM**. Keep the tab visible until the download finishes. To mute an exported track, hide the sound layer or mute the soundtrack. The preview’s speaker button only affects what you hear while editing.
5. Press **Ctrl+S** to save your work. Choose **Publish → Project Export** to download a copy. Exporting a PNG saves a single frame.

**New → Blank video** starts with only a background. Add shapes, text or media using **+**. Drop a picture or SVG over the preview. Click an object to select it. Try “Make it blue”, “Spin it”, “Move it to the top left”, “Set it to 50% opacity” or “Add title Hello there”. Use @ to refer to a named layer.

For another example, choose **New → [Postcard](../Examples/Postcard.mooncut)**. Try “Make the wing blue” or click Greeting to change the message. To build it from scratch, start blank and paste the contents of [Postcard.json](../Examples/Postcard.json) into the prompt.

### What happens during publishing

**Publish** exports the 2D movie at **1280 × 720**. The timeline runs at **30 frames per second**. Use the frame numbers in the editable project when following a timing exercise.

For an angled view, open **… → [2.5D stage preview](stage.md)**. Choose **Scene · WebM** to export the current scene with audio or **Frame · PNG** to save a still. Both stage exports are **1280 × 1024**.

- **Rendering every frame** appears for a movie with sound, transitions or an animated background when the browser supports WebCodecs VP8 and, for sound, Opus. If the browser can encode individual frames but can’t record a WebM stream, MoonCut uses this mode for silent scenes too. MoonCut renders and mixes the movie locally. A complex background can take longer than the movie’s running time.
- **Real-time recording** captures playback and can skip frames. MoonCut uses it when available for a silent movie with a plain background, such as the Pip example, or when the required frame encoders are unavailable. Keep the tab visible. To share the exact editable timing, choose **Publish → Project Export**.

## Give an actor a line

Choose **New → Talking Bear · voice demo** and press Play. The spaceship leaves, then the camera cuts to Bear. Watch the lips close between “come” and “back.” The [example project](../Examples/Talking-Bear.mooncut) includes the recording, so you can play, edit the close-up and export the movie offline. The [Bear drawing](../Examples/Bear.svg) has eight mouth poses grouped under the head.

To start with a different speaker, choose **Assets → Actors** or **+ → Actors**. Pick a character and choose **Done**. The [Unit 404 cast](../Examples/Actors/) includes Unit 404, Channel Zero, Santa 404, Anna, Anna with paper, Frosty, Claude, Hootie and Rex. Bear and Grandma are available here too. The drawings work offline in every workspace. Using one saves a copy to the current asset folder.

**Check the actor’s bar first.** A new actor starts at the playhead and stays for up to one second. Drag the right edge of the bar in **Timeline** so the actor stays visible for the whole conversation. The recording has its own bar.

| If you want to… | Choose in **Talk** | What you need |
| --- | --- | --- |
| Direct an expressive performance | **Engine → OpenAI Sound** | The [local server with Codex and Sound](#direct-a-performance-with-openai-sound). Audition a stock voice and describe the delivery in words. |
| Generate English speech offline | **Engine → Kokoro · local** | The [local voice pack](#local-speech-and-recordings). Adjust pace, pitch, emphasis, pauses and whispers. |
| Perform the line yourself | **Use recording…** | A local recording. MoonCut animates the mouth from the audio. |

All three keep the chosen audio and mouth timing in the project. Anyone with the saved file can play it offline.

1. Pause where the line should start. Click any part of the actor and choose **Talk**. You can also right-click the drawing and choose **Talk**.
2. Choose [OpenAI Sound](#direct-a-performance-with-openai-sound), [Kokoro or a recording](#local-speech-and-recordings). With Kokoro, try `I thought *you* packed the sandwiches!` Select words and click **Emphasis** or **Whisper**, or place the cursor between words and click **+ Pause**. MoonCut adds 350 ms of silence and looks for a quiet spot so the preceding word can finish. **Pace** changes speaking speed and **Pitch** is in semitones.
3. Choose **Generate** for a new Sound line or **Preview** to listen. **Ctrl/Command + Enter** activates that same button. Drag the scrubber to check the mouth. **Camera zoom** at 100% keeps the full picture. Increase it up to 300% to follow the speaker for this line. Changing the zoom reuses the audio. The crop is part of the exported movie.
4. Choose **Add line**. Press Play to hear the line with the rest of the scene. If needed, MoonCut extends the scene up to 60 seconds, keeping existing keyframes and audio at their original times. Uncut visual layers that ran to the end continue to the new end.
5. To revise the take, select the actor and open **Talk**. The list at the top lets you pick a line or start a new one. If the playhead is inside a line, **New line** starts after it. Different actors can speak together.

Changing **Scene length** keeps each voice at its recorded speed. The start of each piece, any gaps, lip movements and close-ups stay at the same times. The length dialog shows when the last line ends. To shorten the scene past that point, move the last line earlier or cut off the part you no longer need. You can keep the original recording.

If an older take cuts a word in two, open the line in **Talk**. When MoonCut finds a misplaced pause, **Fix pauses** previews a repair using the saved recording. It keeps the same length and works offline without the voice pack. Choose **Update line** to keep the repair or **Cancel** to keep the original.

For other editable Kokoro lines, **Regenerate** previews a new take with the same text and settings if the original voice is installed. A new reading can vary slightly in timing. Reopening a project or adjusting the zoom keeps the saved audio.

In the timeline, each take has a microphone icon and an audio waveform. Click the waveform for volume, passage selection and **Edit line**. Cuts, moves and changes to the chosen passage keep the sound and lips together. After cutting a line or linking it to a cue, you can still adjust the camera. Add a fresh line to change the words. Removing the actor leaves the recording as ordinary audio.

### Direct a performance with OpenAI Sound

[Start MoonCut with Codex](#start-with-codex) and enable the **Sound** plugin in your signed-in Codex CLI. Restart an older MoonCut server after updating. Sound uses that account and its usage limits. You can use it without installing the local voice pack or entering an API key.

1. Open **Talk → Engine → OpenAI Sound**. Search stock voices by description, such as `robot`, `raspy` or `Welsh`. **Sample** plays the voice's existing audition. The number distinguishes similar descriptions.
2. Type the words in **Dialogue** and the performance in **Acting direction**. Try “For some reason Grandma is rocking” with “Start puzzled, then whisper the last two words.” Leave **Length** blank for an estimate or enter 1 to 60 seconds in tenths. The line must fit before the end of the 60-second scene limit.
3. Click **Generate** to hear the take with the actor. Check the first and last words. Sound can add a phrase or misread a word. Try a different length or direction, or choose **New take** for another performance. Each generation uses Sound. **Preview** replays the current recording.
4. For the same dialogue, use the take list to hear the last two takes and the saved line, if any. **Add line** or **Update line** keeps the selected recording. Changing lines or closing Talk discards unsaved takes. Cancel stops MoonCut from waiting. A request already sent to Sound can still finish.

MoonCut connects to Sound separately from the scene director. It requests the stock catalog and auditions by voice ID. Generating sends the selected voice ID, line, length and acting instructions, without scene artwork, recordings or other lines. The service may keep the generation in your Sound history. If the connection drops during generation, check that history before requesting another take.

MoonCut lifts quiet recordings and derives mouth movement from the audio. Saved projects include the WAV and mouth timing. You can play, trim, adjust zoom and export offline. Choose **Browse voices** to load the catalog when editing a saved Sound line.

**Try two readings.** Keep the **Dialogue** exactly the same for both takes.

> It was like that when I got here.

For the first **Acting direction**, try “You’re a very small child explaining a very large crater. Rush through the middle, then sound completely innocent on ‘here’.” For the second, try “You’re the detective. Say it quietly and evenly, with a long, suspicious pause before ‘when’.”

Change just the direction and choose **Generate**. Use the take list to compare. **New take** asks for another performance with the same settings. **Preview** plays the selected recording again. When one works, choose **Add line**. Try the same exercise with [two actors trading lines](prompts.md#grandma-and-santa).

### Save a voice preset

Open **Talk**, choose a **Voice**, then set **Pace** and **Pitch** for Kokoro or **Acting direction** for Sound. Click **+ Save** beside **Preset**, give the voice a name and choose **Save preset**. You can do this before typing a line. To update an existing preset, enter its name and choose **Replace preset**.

Choose a name from the **Preset** dropdown to use it with any actor. You can adjust the settings before you preview. The dialogue, recording and camera zoom stay with the line. Click **×** beside a preset to remove it. **Undo removal** brings it back while the list is open. Existing lines keep their voices.

Presets are shared across projects and workspaces in this browser at the same MoonCut address. To take one elsewhere, select it, open **Preset** again and choose **Save voice file**. You can also save the current custom settings directly. Choose **Load voice file…** in another copy of MoonCut to add the `.voice.json` file to its list. The file contains the preset name, voice and delivery settings. The dialogue, audio, length and camera stay with the line. The corresponding voice engine must be available to generate speech.

### Pose a Unit 404 actor

Add two or three portraits to a blank scene to stage them side by side. In **Timeline → All parts**, rotate **Head** to tilt it around the neck. Eyes, brows and accessories move with the head. You can animate those parts separately with keyframes.

**Talk** switches among seven mouth drawings for most of the cast. Channel Zero stretches a single mouth. Choose a voice in MoonCut or use a recording. The drawings come without Unit 404 voice profiles, automatic expressions or scripted gestures.

### Set up a drawing

In **Assets**, look for **Actor rig**. Ordinary **SVG rig** drawings have movable parts. Actors also have a mouth.

- For a smile painted into a face, select the drawing and choose **Rig → Set up actor**. Drag from one corner of the mouth to the other, or click the center and adjust **Mouth width**. Use the arrow keys on the preview for small adjustments. **Animate original** works well for a detailed open smile. **Draw new** adds a moving mouth over a simple smile. Watch the **Talking** preview or choose a still pose, then select **Save & talk**. Use **Rig → Adjust mouth** to refine it later.
- For an SVG with a separate mouth, give a painted part the ID or label `mouth` and draw it open. MoonCut can animate a single pose. If you only drew a thin smile, it keeps your smile at rest and draws an opening during speech.
- For more control, start with `mouth-closed` and `mouth-open`. Add `mouth-mid`, `mouth-wide`, `mouth-round`, `mouth-teeth` and `mouth-fv` for finer articulation. An optional `mouth-rest` supplies the idle expression. MoonCut also recognizes `mouth-a` through `mouth-h` and `mouth-x`. Each pose should occupy the same place on the face.
- To reuse the cast, select the actor after adding a line and choose **Assets → New asset → Save selection** or **Publish → Selected rig**. The SVG keeps the mouth setup, voice and delivery settings. The movie keeps the dialogue and recordings.

### Local speech and recordings

**Use recording** accepts an audio file up to 60 seconds and 32 MB. The mouth follows its loudness. For timed mouth shapes, choose a matching WAV and [Unit 404 performance JSON](https://github.com/hazlema/unit-404/blob/main/docs/PERFORMANCE.md) together in the file picker. This imports speech timing. Set the camera in MoonCut.

To generate English lines offline, use a local [Unit 404 installation with Kokoro and its phonemizer set up](https://github.com/hazlema/unit-404/blob/main/docs/VOICES.md). In the MoonCut folder, run this once with Node 22 or later.

```sh
npm run voices -- /path/to/unit-404
```

If MoonCut is in `MoonTools/MoonCut` and Unit 404 is in `t3/unit-404` under the same parent, `npm run voices` finds it automatically. The installer builds a local `Voices/` folder beside `MoonCut.html` with the stock American English voices, engine and pronunciation data. The full 20-voice pack occupies about 259 MB. It excludes personal voices and pronunciation overrides.

Reopen the HTML file or restart an older `npm start` server. The first generated line loads the model into a browser worker. Later takes reuse it until it has been idle for three minutes. Generation runs on this computer. To create new lines on another machine, keep the pack beside the HTML or install it there. Saved projects contain the recordings and timing, so playback and export work without the pack.

## Play music across scenes

Choose where the sound belongs before placing it.

| What should happen when you move a scene? | Where to put the sound |
| --- | --- |
| A door slam, a voice or a piece of music should travel with the scene. | Use a [scene audio layer](#choose-part-of-a-song). You can cut it and set a different volume on each piece. |
| A song should keep playing through cuts, duplicated scenes and transitions. | Use **Scenes → Soundtrack**. There’s one movie track with its own start, volume, loop and fades. |
| The audience should hear a short hiss only during a channel change. | Choose [**Static**](#add-a-scene-transition) under the outgoing scene and adjust **Static volume**. |

Open **Scenes → Soundtrack**. Drop a song onto the dialog, choose a file or pick a recording from **Assets**. One soundtrack follows the movie clock. If you move a shot, the same beat still lands at the same movie time. Dialogue and effects move with their scenes.

1. In **Full song**, drag the mint window to choose a passage or enter **Start in song**. For example, type **1:05** to skip the first 65 seconds. The whole recording stays available.
2. In **Movie mix**, drag the mint clip to move the music. Click the waveform to seek, drag the pink playhead to scrub or click a scene label to jump to its first frame. Choose **Start here** to cue the music at the pink line. You can also type a time in **Start in movie**.
3. **Fit movie** follows the remaining movie length as you add or resize scenes. By default the song plays once and stops if it runs out. Turn on **Loop to end** to repeat the selected passage. To stop early, leave looping off and choose **End here** at a later point, drag a trim handle or set **Length (s)**.
4. Click **Play mix** to hear the music with speech and effects. Adjust **Volume** while it plays. **Fade in** and **Fade out** are in seconds and apply once at the outer edges of the music. Choose **Apply**, then **Play movie** to watch the result.

For music over just the first two shots of [Three Scenes](../Examples/Three-Scenes.mooncut), leave the movie start at zero, click **Scene 3** in **Movie mix** and choose **End here**. The boundary includes any transition overlap. If you later change a transition, check that cue with **F6**. A longer overlap brings the next shot in earlier while the music stays on the movie clock.

Already added a song to one scene? Open its **Full song** controls and choose **Use as soundtrack**. The music starts at the beginning of the movie by default, keeping the selected passage and volume. It can continue past the end of that segment. **Apply** mutes the original layer so it plays only once. Its cuts and individual levels stay editable. **Undo** restores both changes together.

Click the mint soundtrack row in **Scenes** or **Timeline** to edit, replace or remove it. Its speaker button mutes the music in playback and export. Save the editable project or save to your workspace to keep the soundtrack with the movie.

## Choose part of a song

Place the playhead where you want the music to begin. Import a file, drop it onto the canvas or choose a track in **Assets → Audio** and click **Done**. MoonCut adds the whole recording immediately. The clip initially fills the space from the playhead to the end of the scene or the end of the song, whichever comes first.

The **Full song** strip shows the entire recording whenever the music is selected, even with the timeline zoomed in. The mint window marks the part you hear. For a five-second scene and a one-minute song, drag the window to **0:55** to play the last five seconds. The scene stays five seconds long.

- **Slide the music.** Click the full waveform to choose a start or drag the middle of the window to hear short samples. The clip stays in place. With the waveform focused, use **← / →** for one frame, **Shift + ← / →** for one second, and **Home / End** for the earliest or latest start.
- **Trim either end.** Drag the upper handle for the start or the lower handle for the end. The clip changes length at the same scene position. You can extend it again within the available space. Press **Escape** during a drag to cancel or undo it afterward in one step.
- **Set precise times.** Click **Full song** or a green audio clip in the timeline. Enter **32.5** or **0:32.50** in **Start**, then adjust **Duration (s)**. **Preview** plays the selection. Turn on the loop button to repeat it while adjusting. Click **Apply** to keep your changes.
- **Move the clip.** Drag it on the timeline. After a cut, each piece has its own selection and volume. Move the playhead onto a piece to see it in **Full song**. The editable movie and the library keep the original recording.

### Lower music under dialogue

For music on a scene layer, select **Timeline** and cut the music just before the actor starts speaking and again just after the line ends. Click the waveform between those cuts. Lower **Segment volume** with the slider or type a value such as **0.25** for 25%. Click **Apply**. The music on either side keeps its original level. The waveform gets smaller on the quieter piece. The movie soundtrack has one volume across scenes.

To set one level across the row, check **Apply to all segments** before applying. This replaces any individual levels. The box starts unchecked each time you open the editor. The side panel’s **Mute** button silences the entire layer and keeps your mix for when you unmute it.

### Time a move to the music

Add a song, then ask for something on the beat, like “Make @Spotlight brighten on each hit and settle before the next one.” The director cannot hear audio. MoonCut finds the frames where each sound hits, such as kicks, claps and strong accents, and includes them with the direction. For a movie soundtrack, each scene gets the hits that fall within it. The beats follow the passage you chose, the clip’s start and every cut, so pick the part of the song first. [Try it with Pip](prompts.md#the-last-beat).

Hits closer than a fifth of a second count as one. A drone, soft ambience or silence has no beats, and the director is told to say so rather than guess. The keys it writes are ordinary keyframes. If you later move the clip or choose another passage, send the direction again to match the new timing.

## Direct one moment

Want the bear to wave for just one second? Open **Timeline** and mark a region.

1. Scrub the ruler to frame 30 and click **Start Region**.
2. Scrub to frame 59. The mint highlight follows the playhead, and the readout shows **30–59 · 30 frames · 1.00s**. Click **End Region** to keep the selection.
3. Ask your AI director to “Make the bear wave.” The frame range and duration stay above the prompt, even if you move the playhead or return to Canvas.

Both ends count. You can mark them in either order or click twice at the same frame for a single frame. To pick a different moment, click **Clear Region** first. Changing scenes also clears it.

The region tells the AI where to focus. Preview the result and use **Undo** if it changed more than you wanted. **Quick edits**, clip tools and playback work as usual.

## Quick commands

Click **Commands** just above the chat box. Pick a command to see the direction, where it will run and which director will handle it. Nothing runs until you click **Run command** or **Run on … scenes**. If you’re using Quick edits, **Smooth & enhance** offers **Choose director** first.

- **Smooth & enhance** asks your [AI director](#how-directions-work) to refine the motion between beats while keeping your staging and pauses. It starts on **All scenes**. Choose **This scene** to try one shot first. MoonCut checks that the response keeps the existing layers, cuts, audio and scene length.
- **Fade in segment** brings the picture or sound up to its existing level at the start of the selected clip.
- **Fade out segment** takes the picture to transparent or the sound to silence at the end of the clip.

Click the piece you want on the timeline, then choose either fade. Both work offline and default to **15 frames** (half a second). You can use both on one clip. Change the frame count or set it to **0** to remove just that end’s fade. The timeline shows a diagonal line at each faded edge. Adjacent clips keep their own settings.

### Save a direction

Choose **Commands → New command**. If you have an unsent draft, it appears in the first step. Give it a name, choose the default scope and write a direction. Use **Add step** for a second direction that builds on the first. **Save command** opens a preview. Choose **Edit** there to change or delete a saved command. You can also start from a built-in with **Make a copy**.

Type `@` in chat or a command step to see the layers in the current view. Keep typing to narrow the list. Click a name or use the arrow keys and press **Enter** or **Tab** to insert it. **Escape** closes the list. Use **Timeline → All parts** to pick a part inside a rig.

An `@Grandma` mention keeps that name. For a reusable direction like `Fade in the segment %segment% over 12 frames`, click a macro below the direction or type it in chat. MoonCut fills it in when you run the command.

| Macro | What it uses |
| --- | --- |
| `%segment%` | The selected layer and the bounds of the clip under the playhead, such as `@Grandma (frames 30–89)` |
| `%layer%` | The selected layer, such as `@Grandma` |
| `%region%` | The [marked range](#direct-one-moment) in **This scene** |
| `%scene%` | The scene number, such as `Scene 2` |
| `%frame%` | The playhead frame in that scene |

Try adding a second step with `Fade out the segment %segment% over 15 frames` to save both fades as one command. These fade directions and simple duration changes run locally even with an AI director selected. Other directions use your selected director. Your commands live in this browser across workspaces and stay out of exported projects. Clearing site data removes them.

### Run a batch

**Try a polish pass.** Finish the staging, dialogue and pauses first. With an AI director selected, open **Commands → Smooth & enhance**. It opens on **All scenes**. Switch to **This scene** for a trial, run it and watch with **F5**. If the trial changed the shot, undo it before running **All scenes** so the shot gets one pass along with the others. Reopen the command, check the request count, choose **Run on … scenes** and press **F6** when it finishes.

Choose **All scenes** to run every step in the first scene, then every step in the next, in movie order. A two-step AI command across three scenes can send six requests. Each scene starts with its own settings and playhead. A marked region applies only to **This scene**.

For `%layer%` and `%segment%`, MoonCut looks for the same layer name and type in each scene. For a segment, park each scene’s playhead over the piece you want to edit. If a target is missing or the playhead is in a gap, the preview tells you which scene needs attention. When macros produce different directions, use the **Preview** menu to check each scene without leaving your current one. A command that uses `%region%` needs **This scene**.

To try batching offline, [save a two-step fade and run it on duplicate shots](prompts.md#fade-a-caption-in-every-scene). You can also use a different selection each time you run the same command in **This scene**.

You can **Cancel** while the director is working. MoonCut applies the batch together after every reply passes validation. A failure or cancellation leaves the movie as it was. Requests already sent may still count toward your provider's usage. Use **Undo** to reverse the batch in one step. If another scene has newer edits, MoonCut tells you which scene to undo first.

## Trim, cut, move and delete

Open **Timeline**. Click a clip to select its layer and set the playhead. The outlined segment is the one the toolbar will edit. Scrub on the ruler or in a gap. Use the arrow keys to step one frame. Cutting, deleting and nudging clips with the keyboard only work while the timeline is visible.

- **Drag either end** of a layer bar to trim it. The playhead previews the edge and a label shows the first and last frames, frame count and duration. Drag back to reveal more. Each piece can shrink to one frame and stops at the next piece or the end of its source. On very short bars the start grip is at the top and the end grip is at the bottom.
- **For a precise trim**, Tab to a grip. Use `←` or `→` for one frame, or hold Shift for one second. Home and End take that edge to its limits. Escape cancels a drag.
- **Cut** (`S` or `Ctrl+B`) splits the segment at the playhead on the same row. The current frame starts the right piece. A cut keeps the animation, fades and sound continuous.
- **Delete segment** (`Delete` or `Backspace`) leaves a gap. To remove a pause, cut at both ends, click the waveform between the cuts and choose **Delete segment** in the audio editor. Drag the next piece left to close the gap. If the row is empty, **Restore** brings back the original clip.
- **Drag the body** of a clip left or right to move it with its keyframes. Drag a diamond to retime that keyframe. Hold near the edge to scroll while zoomed, or press Escape to cancel a move. `Alt+←` and `Alt+→` nudge one frame. A piece stops at the next piece or the video edge. Make space first if a clip fills the row.
- **Delete layer** (`Shift+Delete`) removes the row and every segment on it. Open the six-dot menu beside the layer name or select the row and choose **Delete layer** in the side panel. The solid background stays in place.
- In a folder’s six-dot menu, **Ungroup** keeps the contents. **Delete group** removes the folder and everything nested inside it in one undoable edit. Separate voice tracks stay on the timeline as ordinary audio. Undo restores the group and its voice links.

Trimming the start of a recording skips the same amount of sound and lip movement. Trimming the end keeps the current starting point. To pick a different passage at the same length, slide the selection in **Full song**. Audio segments can each have their own passage and volume. A cut through a quiet piece gives both halves the same level.

Trim a folder to control when all its parts appear together. Choose **All parts** to edit the original clips inside. An actor’s voice stays on its own row. Locked layers and the fixed background have no grips. Use the soundtrack editor for music that spans scenes.

Each gesture takes one undo step. The editable project saves the trims, cuts, gaps and positions. You can also select a segment and ask the director to cut or move it.

## Stack and lock layers

Right-click a drawing or select **Arrange** next to **Edit**. **Raise layer** and **Lower layer** move it one step. **Bring to front** and **Send to back** move it all the way. The drawing stays selected even if another layer covers it. On the canvas these commands move a whole rig together. To reorder individual parts, choose **Timeline → All parts**.

The top visual row draws in front. Drag its six-dot handle and release at the purple line. Hold near the top or bottom to scroll, or press Escape to cancel. Click the handle for move commands. With the handle focused, use ↑ or ↓ for one step, or Home and End for the top and bottom. Audio rows move within the audio section. A solid background stays at the back.

Click the padlock next to the eye to protect a layer. Its clip gets diagonal stripes. You can still play and scrub, and move other layers around it. Unlock it before editing, hiding, removing or moving it. The agent can’t override locks. Locked cues keep their timing, and retiming the entire video requires unlocking all layers.

A locked part stops a group drag. Alt-drag an unlocked part to move it or turn it around its pin. Undo and redo include locks and stacking order. Both are saved with the editable project.

## Group and pose parts

- Open **Rig → Group layers** or press **Ctrl+G**. Name a folder and check the layers to include. You can also Ctrl-click layer names first. A folder can contain other folders. Use the arrow beside a parent to expand or collapse its visible children. Choose **All parts** to see the pieces inside a drawing.
- Drag a row’s six-dot handle onto the center of a folder to drop it inside. Drop beside a row outside the group or choose **Move out one level** on the handle. A folder moves and draws as one unit. Its clip spans its contents. Moving it shifts the child clips and keys together. A locked parent protects its descendants.
- Click a folder name to animate the group’s position, size, rotation or opacity. Ordinary canvas dragging moves the whole actor. Alt-drag moves a free part and its children. On a pinned SVG part, **Alt-drag** keys a turn at the playhead. Older **Drag group** labels still work for independent parts.
- For ordinary scene layers, **Rig → Rig & pivots** lets you choose a part, its parent, its role and optional joint limits. Click in the picture to place the hinge. The slider tests rotation. Select another part to continue, then apply the whole rig in one undoable edit. Reparenting preserves placement at the current frame. Ungrouping removes the controller and its animation, so keep the folder if you want to retain its motion.
- **Shift-drag** a hand or foot on the canvas to pose two connected hinges. Place the pivots first. For example, parent a hand to a forearm, and the forearm to an upper arm. The solver keys the elbow and shoulder at the playhead. Reach and joint limits can stop the endpoint short of the pointer. Use the inspector or timeline to adjust the resulting keys.

### Rig an SVG once and reuse it

1. Drop **Examples/Lamp.svg** on MoonCut, or choose **+ → Import SVG rig**. The drawing opens on its own. Nothing is added to the timeline yet.
2. Use **Move** to select and drag pieces. You can also select a part or a whole group in the parts list. Drag empty space to pan, scroll to zoom, and use the fit button to see the whole drawing.
3. Select **Base**, choose **Pin**, click the round hinge where the arm meets the base (213, 334), then select **Lower arm**. Pick the part on the drawing, in **Parts** or in the **Attach** list. Press Escape to cancel a pin.
4. Select **Lower arm**, choose **Pin**, click the elbow (329, 194) and choose **Upper arm**. Repeat from **Upper arm** at the collar (173, 95) to attach **Shade**. Set **Bulb**’s parent to **Shade** and **Switch**’s parent to **Base** for the pieces that simply travel with them.
5. Select **Lower arm** and drag it in **Move** or use **Test turn**. The elbow, shade and bulb follow. Use **Set as start** to keep the turn as the starting angle. To keep the shade aimed down as the arms turn, select **Shade** and check **Keep angle**. It can still turn independently and follows rotation of the whole drawing.
6. Choose **Save to Assets** to reuse the lamp in MoonCut. **Save rig** (Ctrl S) downloads **Lamp-rigged.svg**, which you can drop into any scene, even after restarting MoonCut or renaming the file. **Add to scene** places a copy in the current video.

**If you already placed pivots**, choose a part, set its **Parent**, then click **Pin to parent**. The mint pin holds that pivot on the parent through every frame. When you use the **Pin** tool, a piece with an existing pivot snaps that pivot to the new pin, carrying its children with it. A piece without a pivot gets one at the clicked point and stays where it is. Each piece can carry several others and has one parent.

Use **Place joint** or enter **Pivot** coordinates to refine a contact. With the canvas focused, arrow keys nudge the hinge in **Place joint** mode. Shift moves ten pixels. Set angle limits or give the joint a name if needed. **Unpin** releases the piece to the drawing’s root and keeps its pivot. Undo and redo in this window affect only the drawing.

#### Set a starting pose or recover a missing piece

Select a piece in **Parts** or the **Part** menu, even if it is off-screen. **Find part** centers the view without moving anything. For a lost lamp bulb, select **Bulb** and click **Reset position**. This clears the bulb’s own offset and fits the drawing back into view. The shade and both arms keep their poses, pins and animation. **Reset angle** clears only the selected piece’s starting turn.

In **Starting pose**, X and Y are offsets from the original SVG artwork, measured in SVG units along the parent’s axes. Zero keeps the piece in its original place relative to its parent, even after the parent has moved or turned. In **Move**, drag a free piece or Alt-drag a pinned piece to reposition it along with its pin and children. Arrow keys nudge the selection when the canvas has focus.

Enter an **Angle** in degrees, or use **Test turn** and click **Set as start**. Each part turns around its own pivot, or its center if it has no pivot. Test turns, rotation keys and joint limits are relative to the new starting angle. **Save rig** stores the starting pose in the SVG.

If a piece went missing only in one scene, choose **Timeline → All parts** and click its name. Under **Saved SVG**, use **Reset position** or **Reset angle**. This restores the selected part to the saved rig in that copy. A manual move carries its existing animation path back with it. If only keyframes changed, the reset sets the saved value at the playhead and leaves other keys in place. A pinned part takes its position from the pin, which you can adjust in **Rig & pivots**.

In the scene, **Alt-drag** the lower arm to turn it, or **Shift-drag** the shade to pose both arms. A pin takes precedence over local position animation. Existing position keys remain available if you release the pin.

To try the finished example, drop **Examples/Lamp-rigged.svg** directly into a shot. **Rig → Edit SVG file** opens an already rigged drawing for editing. To edit a copy in a shot, select one of its parts and choose **Rig → Rig & pivots**. **Save rig** downloads an updated SVG. **Apply to scene** updates only that copy, preserving its animation. **Publish → Selected rig** on an SVG part downloads the bound drawing. Test turns, scene placement, clips, keyframes and reactions stay out of the SVG. **Publish → Project Export** keeps the entire movie, including a copy of each drawing.

The original artwork remains in the SVG. MoonCut writes file-local part IDs, parent links, labels and rest offsets as `data-mooncut-*` attributes. A part’s local starting turn is stored in degrees as `data-mooncut-angle`. A pinned part stores `data-mooncut-pin="follow"` or `data-mooncut-pin="keep-angle"`. Its pivot gives the shared contact in the root viewBox, which also supplies the units for layout offsets. Other SVG viewers display the source artwork. Keep custom attributes when optimizing a rigged drawing. **Examples/Bear.svg** also shows the supported hand-authored tags `data-base-type`, `data-role`, `data-joint`, `data-facing`, `data-actions`, `data-pivot="x y"` and `data-limits="-45 45"` in degrees. Drawings with existing joints or pivots open ready to animate.

Use a self-contained static SVG under 3 MB with a viewBox or pixel dimensions. Groups become folders and painted shapes become parts. Labels come from Inkscape labels, accessible names, titles and IDs. Put `data-part=""` on a group to keep its shapes together as one part. A flattened path stays one piece. Effects spanning multiple parts can look different when separated. Scripts, embedded media, external resources and animated SVGs are unsupported. **+ → Import SVG as image** keeps the drawing flat.

For groups built from ordinary scene layers, **Publish → Selected rig** still saves a `.rig.mooncut` file. **+ → Import saved rig** accepts those files and rigged SVGs.

### Reactions

Choose **Rig → Link reaction**. Pick the part that reacts, an object to watch, and an event. Delay is in frames. A negative delay starts the gesture early. Use the relative keys to add changes to one or more properties. For example, a rotation of 20 at frame 6 turns the joint 20 degrees further six frames after the gesture starts. Return to zero for a smooth recovery.

The first matching event controls the gesture. **Passes** means the centers cross on the selected axis. **Enters** and **Exits** use the center of the object. **Comes within range** measures center distance in pixels. **Reaches** checks a horizontal or vertical coordinate. **Finishes** uses the last visible key, falling back to the clip end. The calculation samples underlying motion before reactions, preventing feedback loops. A missing event shows as waiting. Each part has one reaction with multiple property tracks. Deleting an event source or reference removes dependent reactions. Undo restores them.

## How directions work

Browse [Prompts to try](prompts.md) for a chase with three catches, a conversation, a beat-timed dance and ways to revise just one gesture.

The director button under the prompt shows the active engine. In Canvas, a new AI animation starts playing unless you prefer reduced motion. With the timeline open, the playhead stays in place. When a reply includes **Show frame**, click it to jump to a useful preview. New visual layers appear above existing ones.

Use @ to point out the main actors. The director can also adjust other layers to carry out the action, such as bringing up the Encore stars when Pip dances. Lock any layer you want to keep unchanged.

To let the director choose the running time, add “Choose the length and pacing of this scene.” A direction about individual actions keeps the current scene length. A locked layer prevents whole-scene retiming.

You can ask for “a 15-second video” or “make the whole video 12 seconds long.” Without a marked region or the %segment% macro, “make this segment 10 seconds” and “make this section 10 seconds” also set the active scene’s length. MoonCut prepares the requested length for the director, including existing cues, then applies the timing and edits together. Undo reverses the entire direction. A cue such as “raise the sign at 2 seconds” is a local instruction. For a duration change alone, “set video length to 8.5 seconds” also works offline.

- **Quick edits** is a limited offline parser. It matches layer names, tags, simple commands, basic colors and existing animation controls. It can ask which object you meant. It cannot invent arbitrary actions.
- **Browser AI** is offered when the browser reports a usable on-device language model. If it is installed and ready, MoonCut selects it automatically when no server is configured. If a download is needed, choose Browser AI before sending your first request. The download can be large. Model availability and output quality depend on the browser and device.
- **Use another chat** works with an existing assistant. Type a direction without sending it. Click the director button and choose Use another chat. Copy the prompt, send it to your agent, then paste the JSON response into MoonCut and press Enter.
- **Codex** is the default when the local server finds a signed-in CLI and you haven’t configured another model. The editor accepts a list of changes and checks the whole list before applying it. Undo reverses the entire edit.

Try this with a model in a blank video.

> Make a five-second animated postcard of a paper boat on a lake at sunset. Build the boat from separate vector shapes. Let the hull bob and the sun slowly set. Fade in “See you soon” at the end.

The director gets layer names, on-screen text, vector coordinates, animation tracks, detected beat frames, the selection and the playhead. Individual directions include recent conversation. Each scene in a batch starts with fresh conversation. The director gets the speaker and timing of a voice clip. It cannot listen to the line or see the contents of a photograph. Give ambiguous layers distinct names, and mark the exact moment if a gesture needs to land on a particular word.

## Alternative model server

Setting MOONCUT_MODEL explicitly switches the server from Codex to an OpenAI-compatible provider. For an existing local server, replace the placeholder with your installed model ID.

```sh
MOONCUT_BASE_URL=http://127.0.0.1:11434/v1 MOONCUT_MODEL=your-model-id npm start
```

For a hosted provider set MOONCUT_BASE_URL to its HTTPS API base including the version, MOONCUT_MODEL to your model ID and MOONCUT_API_KEY in the environment. The endpoint must accept Chat Completions with JSON object output. Open [the local editor](http://127.0.0.1:4318/). When a model is configured its name appears beside Send. The API key stays in the server process. The configured provider receives the model context when you send a direction in this mode. Stop the server with Ctrl C.

## Editing and implementation

The editor uses 1280 × 720 at 30 fps. Each scene runs for 1–60 seconds with up to 100 layers, including folders. A movie can exceed 60 seconds across scenes. Drop one plain SVG at a time to rig it. In a multi-file import, saved SVG rigs load as actors and plain drawings stay flat. Slideshows use flat pictures. The editor cannot infer hidden parts of a flattened drawing or import video footage. Media is held in memory. Prefer short audio and reasonably sized images.

Older projects open as Scene 1. Single-scene projects and saved rigs keep the version 2 file format. Movies with multiple scenes use version 3, which stores the ordered scenes, their playheads and folded layers, the active scene index and one table of referenced media.

Select a layer to change its base properties. Under **Animation**, select a channel and set a value at the playhead. Drag a timeline diamond to retime the keys at that frame. Values interpolate smoothly. Space plays or pauses. Arrow keys step a frame. F expands the preview. Ctrl Z undoes the whole edit. Ctrl S saves. Undo and chat history last for the current session.

Every director uses the same transaction format in src/contract.js. Each edit addresses a layer ID. A transaction can set properties, animate numeric channels with arrays of frame and value pairs, add shapes or text, remove layers or change stacking order. The optional top-level `length` is a total frame count. The editor retimes existing clips before applying the returned edits. A direction with a recognized duration provides the director a working scene of that length and a `requestedLength`. Otherwise `allowRetime` indicates whether the director can choose a new total. The engine validates the whole transaction on a copy before committing. Painted visual layers share a color control. Image tint preserves shading and transparency. Text and vector shapes use a direct fill.

The director can create a layer and refer to its ID again to animate or position it in the same reply. Use `"order":{"above":"layerId"}` or `"order":{"below":"layerId"}` to insert it directly next to another layer. Placing it at the back keeps it above the base background, including artwork tagged as a background.

The sample drawings and their controls live in src/art.js and src/template.js. The sample bear exposes mouth, paw, head tilt, sleep and hug controls. These are specific to the artwork. The heart effect and chime use the generic follow property to track the peak of another layer’s channel. Imported layers do not acquire those sample controls.

Run `node build.mjs` to regenerate the standalone HTML and `npm test` for the logic tests. The optional server uses the generated HTML. The tests use a simulated model response. Project files from the first demo are migrated on open, with approximate timing and appearance for the old custom effects.

For browser checks after building, use `playwright-core` and its Chromium browser. The tests run without live model calls.

- `node tests/test-codex-browser.mjs` checks Quick edits, setup instructions, artwork and voice options, and director selection with simulated login states.
- `node tests/test-opus-browser.mjs` uses FFmpeg and ffprobe to check WebM packet spacing, exact sample counts and the last audible samples across scene cuts in Chromium and with simulated WebKitGTK timestamps.
- `node tests/test-scenes-browser.mjs` checks scene creation, the scene menu, saving a single shot, duplication, selection, independent editing history, deletion, keyboard and touch reordering, scrolling and legacy files.
- `node tests/test-movie-browser.mjs` reopens a rigged movie, edits its third scene, tests preview and export cancellation, then decodes the WebM to check the order of the shots and the timing of the sound.
- `node tests/test-transitions-browser.mjs` checks transition settings, previews, reopening and the picture and sound of an exported movie.
- `node tests/test-audio-browser.mjs` checks waveform selection, audition, cuts, short recordings, touch, project reopening, the beats sent to the director and the audio in the exported WebM.
- `node tests/test-soundtrack-browser.mjs` checks the movie clock, scene jumps, overlapping transitions, fades, looping, workspace saves, reusing a scene recording and the decoded WebM audio.
- `node tests/test-talk-browser.mjs` checks speaker setup, voice settings, imported timings, independent actors, offline reopening and the mouth and sound in a decoded WebM. Use `MOONCUT_TEST_VOICES=1 node tests/test-talk-browser.mjs` to test the installed Kokoro pack.
- `node tests/test-sound-browser.mjs` checks stock voices, comparing takes, presets and editing a saved take without Codex. It uses simulated speech.
- `node tests/test-voice-presets-browser.mjs` checks reusable voice settings, portable preset files, removal, touch and keyboard controls, and unavailable voices.
- `node tests/test-actors-browser.mjs` checks all nine Unit 404 rigs, rendered lip movement, neck pivots and staging in the offline editor.
- `node tests/test-assets-browser.mjs` checks category tabs, recent usage, workspace and episode folders, search, ordering, independent layers, SVG editing, project reopening and narrow layouts in both storage modes.
- `node tests/test-workspaces-browser.mjs` checks workspace previews, multiple projects, Save as, shared assets, switching, cancellation, stale edits, failed saves, corrupt media and reopening movies in both storage modes.
- `node tests/test-generation-browser.mjs` checks references, previews, cancellation, the handoff to another chat, rigging and reuse with simulated model responses.
- `node tests/test-shader-browser.mjs` checks the 15 backgrounds, generation with references, invalid shader handling, import, editing, keyframes, project portability and storage.
- `node tests/test-shadertoy-browser.mjs` checks direct paste, preview, saving, folder refresh, invalid files, small screens and standalone import. Set `MOONCUT_TEST_SHADER` to try another self-contained Image pass.
- `node tests/test-shader-export-browser.mjs` checks WebCodecs, frame timing, audio response, seeking across cuts, PNG, cancellation and real-time fallback. It also counts decoded frames with `ffprobe` when available.
- `node tests/test-canvas-browser.mjs` checks the first video, SVG layout, typed layer mentions, director timing, cancellation, manual keyframe edits, view switching, reopening, PNG and WebM export.
- `node tests/test-commands-browser.mjs` checks saved commands, macro expansion, clip fades, batch order, cancellation, rejected edits and undo across scenes with simulated director replies.
- `node tests/test-resize-browser.mjs` checks corner handles, animated rigs, placement, touch, keyboard control, undo, cancellation and clean PNG exports.
- `node tests/test-rotate-browser.mjs` checks whole-drawing rotation, pivots, angle snapping, grouped artwork, touch controls, cancellation, undo, audio preservation and project reopening.
- `node tests/test-arrange-browser.mjs` checks edge snapping, temporary guides, background fill, layer ordering, locks, touch controls and keyboard access.
- `node tests/test-timeline-views-browser.mjs` checks nested drawings, selection, audio and switching between **Scene** and **All parts**.
- `node tests/test-svg-browser.mjs` rigs the lamp offline, downloads the SVG, drops it into another scene and verifies independent copies.
- `node tests/test-browser.mjs` checks the full timeline, playback, posing, reactions, rig reuse and project reopening.
- `node tests/test-region-browser.mjs` checks region selection, zoom, retiming, small screens and which frames reach each AI director.
