# MoonCut for desktop

The Tauri app opens the same editor and examples as [MoonCut in a browser](../README.md). Launching the window starts a private local server. Closing the window stops it. You can leave the browser version running.

## Try a build

[Download the latest release](https://github.com/hazlema/mooncut/releases/latest) for your platform and extract the whole archive into a new folder. Keep the executable and its resources together. Node.js is included.

| Platform | Archive | How to start |
| --- | --- | --- |
| Linux x64 | `linux-x64.tar.xz` | Run `./MoonCut` in the extracted folder. Use GTK 3, a recent [WebKitGTK 4.1](https://v2.tauri.app/reference/webview-versions/) and GStreamer with VP8 and Opus support. |
| Windows x64 | `windows-x64.zip` | Open **MoonCut.exe** after extraction. If prompted, install or repair the [Microsoft Edge WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). |
| Intel Mac | `macos-x64.zip` | Open **MoonCut.app** on macOS 13.5 or later. The bundled Intel Node runtime sets this minimum. |

Windows builds are unsigned. The Mac app has a local ad hoc signature and has not been notarized. Windows or macOS may warn or block launch. Only run builds from a source you trust.

1. Choose **New → Talking Bear · voice demo** and press **F5**. Press **Ctrl+S** to save it, close the window and reopen MoonCut. Try **New → Three Scenes** and **F6** to play all the shots.
2. Press **Ctrl+P** to publish a WebM, save a PNG or choose **Project Export** for an editable `.mooncut` copy. These files go to your system’s Downloads folder. A repeat download gets a numbered name.

## Updates and privacy

MoonCut checks GitHub for the latest published release on the first launch each UTC day. A green dot on **…** means a newer release is available. On desktop, copy the release link into your browser. Download and install updates yourself.

To turn off daily checks, choose **Check for updates** on the welcome screen or in the **…** menu and clear **Check on startup once a day**. The setting stays in this browser or desktop profile. You can still use **Check now** at any time. GitHub receives ordinary network information including your IP address. MoonCut sends no project content, prompts or installation identifier.

On desktop and with `npm start`, automatic checks download the latest release’s small `mooncut-version.json` file. GitHub’s public download count for this file gives us a rough measure of use. Manual checks, standalone HTML and fallback checks for releases missing the file use the public releases API and don’t add to that count.

### Reading the tally

Run `npm run usage` in the repository to see version checks and platform archive downloads separately. The command reads public metadata and leaves the counters unchanged. **Checks** counts downloads while that release was the latest, regardless of the version people were running. A dash means the release has no version file. Turn off automatic checks on development machines to exclude your own future checks. Automated browser sessions default to checks off.

One person opening MoonCut on five different days can contribute five checks. Offline use and people who turn off checks are missing, and bots can fetch release files. Use this to gauge activity over time. It can’t tell you how many distinct people used MoonCut.

## Workspaces and voices

Projects, workspace assets and shared backgrounds stay in your desktop library when you replace the app. To bring in an existing movie, choose **New → Open project…** and save it with **Ctrl+S**.

- On Linux, look in `~/.local/share/studio.mooncut.desktop/` or the corresponding `$XDG_DATA_HOME` folder.
- On Windows, use `%LOCALAPPDATA%\studio.mooncut.desktop\`.
- On macOS, use `~/Library/Application Support/studio.mooncut.desktop/`.

To work directly in an existing MoonCut library, set `MOONCUT_HOME` to the **parent** of `workspaces/` and `Backgrounds/`. MoonCut also recognizes a legacy `Workspaces/` folder. Close the other editor before using the same library from two places.

```sh
MOONCUT_HOME="$HOME/path/to/mooncut" ./MoonCut
```

MoonCut starts in **Quick edits** if it can’t find a signed-in Codex CLI. You can edit, save and publish offline. Recorded lines still play, and you can import a recording in **Talk**.

- **Codex** is optional. Click **Set up Codex** beside **Commands** on a blank scene, or click **Quick edits** below the prompt. [Install the CLI](https://developers.openai.com/codex/cli/), run `codex login` in a terminal, then save your work and reopen MoonCut. Look for **Codex** under the prompt. If `codex login status` works in your terminal but MoonCut can’t find Codex, set `MOONCUT_CODEX_BIN` to the full path of the executable before launching. A [configured alternative director](guide.md#alternative-model-server) stays selected even without Codex.
- **OpenAI Sound** also needs the [Sound plugin](guide.md#direct-a-performance-with-openai-sound) enabled in Codex for new takes.
- **Kokoro** is optional. An existing recording plays without the [local voice pack](guide.md#local-speech-and-recordings). For new local takes, set `MOONCUT_VOICES_DIR` to the pack folder containing `kokoro.js`, or place the pack in `Voices/` under the desktop data folder. MoonCut also looks beside the editor in `resources/Voices/` or the checkout’s `Voices/` during development. The archives omit the pack and your personal library.

The default desktop port is **4319**. The browser server uses **4318**. If the desktop port is busy, close the other desktop window or launch with `MOONCUT_DESKTOP_PORT=4320 ./MoonCut`. Keep that port consistent to reuse your desktop Quick Commands and voice presets. They’re stored by the webview under that origin.

## Run from source

Use Node.js 22 or later, stable Rust with Cargo and the [Tauri build prerequisites for your OS](https://v2.tauri.app/start/prerequisites/). On Windows, use the MSVC Rust toolchain with Visual Studio C++ build tools. On macOS, install Xcode and its command line tools. Run from the repository root on the `standalone` branch.

```sh
npm run desktop
```

This rebuilds the editor, compiles the native window and starts the app. The first build fetches Rust dependencies. You can still use `npm start` or open `MoonCut.html` directly.

## Build a release

Choose the pair for the platform you want. With no target, both commands default to x64 for the host OS. On Linux, install `tar`, `xz-utils` and `binutils` as well as the Tauri prerequisites.

```sh
# Linux x64
npm run release -- linux-x64
npm run test:release -- linux-x64

# Windows x64, on Windows or Linux
npm run release -- windows-x64
npm run test:release -- windows-x64

# Intel Mac, on macOS with the Apple SDK
rustup target add x86_64-apple-darwin
npm run release -- macos-x64
npm run test:release -- macos-x64
```

The build writes a versioned archive and its `.sha256` checksum to `dist/releases/`. It leaves your expanded development app and workspaces alone. The first build downloads the target’s official Node.js distribution. [The runtime manifest](../tools/release-runtime.mjs) pins each file to its [published SHA-256 digest](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt). Subsequent builds verify the cached copy in `dist/.node/`.

To verify a downloaded release, check out its tag and run `npm run test:release -- linux-x64 <folder>` with the folder containing the archive and checksum. Substitute `windows-x64` or `macos-x64` for the other downloads.

On a matching x64 host the build also runs the Rust tests with the release compiler settings. The Windows build links the Visual C++ runtime into the executable so the ZIP needs no separate Visual C++ installer.

The release test extracts the archive into a temporary folder and checks the checksum, executable architecture, editor, runtime license and absence of private project files. On the target OS it also runs the bundled server, saves each example twice and reopens the projects after a restart. On Apple silicon, running the Intel binaries requires Rosetta.

### Build Windows on Ubuntu or Pop!_OS

```sh
rustup target add x86_64-pc-windows-gnu
sudo apt-get install gcc-mingw-w64-x86-64 binutils-mingw-w64-x86-64 zip unzip
npm run release -- windows-x64
npm run test:release -- windows-x64
```

An extracted MinGW toolchain with `dist/.tools/mingw/bin/x86_64-w64-mingw32-gcc` also works. This cross-build includes `WebView2Loader.dll` beside the executable. Keep that file in place. Linux verifies the Windows archive and executable headers. Run the app on Windows to check the native webview, audio and movie export.

### Build with GitHub Actions

[Desktop release](../.github/workflows/desktop-release.yml) builds on Linux, Windows and [Intel macOS runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). Each job tests its own archive. The Windows job also opens and closes the editor with a disposable data folder.

- **Test builds** — Push to `standalone` and open **Actions → Desktop release** to download the artifacts from that run. Once the workflow is on the default branch, you can also choose **Run workflow** and select a branch. Branch pushes and [manual runs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch) never create a release.
- **Draft a version** — Keep the versions in [tauri.conf.json](../src-tauri/tauri.conf.json) and [Cargo.toml](../src-tauri/Cargo.toml) together. Refresh [Cargo.lock](../src-tauri/Cargo.lock) with `cargo check --manifest-path src-tauri/Cargo.toml` after changing the version. Push a matching tag such as `v0.1.0` on the commit you tested. After all jobs pass, GitHub creates a **draft** with the three archives, checksums and `mooncut-version.json` for automatic update checks. Review the notes and test the downloads before choosing **Publish release**.

## Make a local Linux folder

```sh
npm run desktop:build
npm run desktop:build -- --system-node
```

The first command creates `dist/MoonCut/` and an archive for the build machine’s Linux architecture. The second creates `dist/MoonCut-slim/` and a separate archive. Run either command on its own. Packaging uses `tar` and `xz`. The regular build also uses `strip` from binutils to remove debug symbols from the packaged copy of Node.

For the regular build, use an official Node binary with its matching license one directory above `bin/`, or point `MOONCUT_NODE_LICENSE` at that license. A dynamically linked distribution build of Node can require extra system libraries on another machine.

## Verify changes

- `npm test` runs the editor and server unit tests.
- `npm run test:desktop` checks startup with and without Codex, alternative director selection, isolation and shutdown. It saves and reopens the bundled examples across a restart in a temporary data folder.
- `cargo test --release --locked --manifest-path src-tauri/Cargo.toml` checks native download handling.

For a final window check, try publishing **Pip and the Spotlight** (silent), **Northern Lights** (shader) and **Talking Bear** (dialogue). Verify both the picture and audio before sharing a movie.
