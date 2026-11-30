# Score Glow agent workflow

This repository is self-contained for an agent with a terminal and the system tools listed in README.md. It does not require an agent skill.

1. Read the system dependency table in README.md. Set SOUNDFONT_PATH. Set FLUIDSYNTH_PATH when the synthesizer is outside PATH.
2. Run npm ci, npm run setup, and npm run doctor. Use the missing-tool error to resolve installation failures.
3. Run npm run demo and wait for the renderer to complete. The output is out/evening-walk.mp4.
4. Put a user MIDI in input/ and run npm run make. Use npm run watch for a running drop-folder workflow. For explicit paths and settings, run npm run build:video with --midi, --title and --out. See README.md for supported files and switches.
5. Verify the command reports the expected frame count and an AAC track. For a visual check, inspect the opening, a chord with multiple noteheads, and frames before and after a score line change.

MIDI pitches and precise attack times feed both FluidSynth and the rendered light positions. Verovio creates the SVG. The scripts match each attack to an engraved notehead. Place visual adjustments in src/ScoreGlow.tsx and input or build changes in scripts. Generated files in src/generated.ts, public/generated, .cache and out are ignored. Run builds sequentially within a checkout.
