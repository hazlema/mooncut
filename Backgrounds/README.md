# Shared backgrounds

Put plain `.glsl` or `.frag` files directly in this folder. Open **Assets → Backgrounds** in the local server version of MoonCut or choose **Refresh** there. No rebuild is needed.

Each file can contain a self-contained Shadertoy Image pass with `mainImage` or a Unit 404 `bg` function. Use up to 32 KB per file. Extra passes, textures and external inputs are unsupported.

This folder appears in every workspace. MoonCut reads these files in place and saves a copy of a selected shader inside the movie. After editing a file, refresh and select it again to update the scene. Personal shader files here stay out of Git.
