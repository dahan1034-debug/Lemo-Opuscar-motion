# Usage · طريقة الاستخدام

This repository is a full mirror of [lemomo-ai/lemo-opuscar](https://github.com/lemomo-ai/lemo-opuscar).
It is ready for any AI coding agent (Claude, Gemini, Codex, Freebuff and others): the agent reads
[`AGENTS.md`](AGENTS.md) and follows it.

## How to make a film

1. Pick a style from [`styles/`](styles/). The index is [`styles/README.md`](styles/README.md):
   99 styles, each in its own folder.
2. Read `styles/<folder>/STYLE.md`. It holds the fixed rules of the style: look, colour, type,
   motion, camera, sound and pitfalls. Do not change those rules.
3. Follow the workflow in [`AGENTS.md`](AGENTS.md):
   - write a `TREATMENT.md` first (story and structure for your own topic);
   - then learn techniques from the style's `DEMO.md` and `demo/`;
   - direct with [`DIRECTOR.md`](DIRECTOR.md) and build with [`TECHNIQUE.md`](TECHNIQUE.md);
   - tool commands are in [`core/README.md`](core/README.md).
4. Never build inside `styles/`. Copy what you need into the film's own project folder.

Example prompt to an agent:

```text
Use the [style name] style from styles/ and follow its STYLE.md and AGENTS.md
to make a film about [your topic].
```

## Where things are

| Path | What it is |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | Instructions for AI agents (entry point) |
| `styles/` | 99 film styles + `_template`, each with `STYLE.md`, `DEMO.md`, `demo/` |
| `plugin/skills/lemo-opuscar/` | Agent skill: `SKILL.md` and `scripts/setup.sh` |
| `core/`, `tools/` | Film engine and build tools |
| `docs/`, `styleboard/` | Gallery site and style pages |
| `DIRECTOR.md`, `TECHNIQUE.md` | Directing and building guides |
| `MY-STYLES.md`, `MAINTAINING.md` | Making your own styles; adding a style to the library |

## Agent-ready

- The repository is a mirror: all branches, tags and commit history of the source are kept.
- `AGENTS.md` sits at the root, so Freebuff and other agents find it automatically.
- The original files were not changed, except `core/image/gen_image.py` (a multi-backend image generator, added by us).

## Image generation (styles marked ✦)

Three styles need an image generator: `comic-history`, `manga-panels`, `text-flash-cuts`.

1. Set one key (recommended): `POLLINATIONS_API_KEY` (free key at https://enter.pollinations.ai/keys),
   `GEMINI_API_KEY` or `OPENAI_API_KEY`. Or install the Codex CLI and run `codex login`.
2. Check: `python3 core/image/gen_image.py --check` (exit 0 = ready).
3. Generate a test image:
   `.venv/bin/python core/image/gen_image.py "a red lantern on a white table" --aspect 16:9 --out gen --name test`
4. Without any key, the script falls back to the keyless Pollinations Classic route: no sign-in, but 1 image per
   45 seconds, 768×768 max size, a wordmark, and no reference images. Demos that chain references cannot finish
   with it.

See `core/README.md`, "Image generation", for all backends and environment variables.
