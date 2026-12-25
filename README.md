# VJITverse | Start here, Himanshu

**Revision 05 · Phase 3 handoff · 25 December 2026**

Open [the latest entrance views](reference/VJITverse-Entrances.png) first, then [the full campus](reference/VJITverse-Overview.png). The [13-page review](reference/VJITverse-Review.pdf) has a clickable map on page 2, roads on page 11 and the latest corrections on page 13.

Your first goal is a working exterior walkthrough starting at the VJIT gate. The GLB and editable Blender model are ready. The web app will be built in Phase 3. No application install or run command exists yet.

## 1. Open one shared folder

1. Extract the ZIP. Open the **VJITverse** folder containing this README and AGENTS.md in Antigravity IDE. If you use the Antigravity desktop app, add that folder to a project and choose **Local** when offered.
2. Keep the terminal and the Agent panel in the same checkout. Use **Terminal → New Terminal** in the IDE. With the desktop app, a separate terminal in the same directory works too.
3. Use your own accounts. If starting a new shared repository, follow [Team setup](docs/EDITS.md) before editing. If Abhinay has already shared one, use that checkout. Do not create two independent repositories.
4. Check that Node.js with npm and Git are installed. Install the [official Codex CLI](https://github.com/openai/codex#installing-and-running-codex-cli) once if needed. Run these lines in the project terminal.

```sh
npm install -g @openai/codex
codex
```

Choose **Sign in with ChatGPT**. Type `/model` inside Codex. Select the Astra model your account offers, preferably GPT-6.3 Astra with Medium reasoning if available. If already installed, run just `codex`. On Windows, if PowerShell blocks npm scripts, open a Command Prompt terminal and use `npm.cmd` and `codex.cmd` instead.

**How they connect** — Astra uses Codex in the terminal. Antigravity runs its own agent in the Agent panel. The bridge is a real file in the shared folder. Each tool has its own conversation. No API key exchange, browser extension or third-party connector is required for this workflow.

## 2. Paste into Astra in Codex

> Read AGENTS.md and prompts/01-ASTRA.md. Plan the VJITverse Phase 3 walkthrough using Revision 05. Save only docs/PLAN.md. Do not implement anything. Stop after the plan.

The [full planner instructions](prompts/01-ASTRA.md) are in this folder. Let Astra finish. Review `docs/PLAN.md` in the editor. It should start with **VJITverse | R05 implementation plan** and cover loading, movement, corrections and testing. The ZIP intentionally leaves that file for Astra to create. If your session only returns text, save the Markdown at that path.

## 3. Paste into Antigravity’s Agent panel

> Read AGENTS.md, docs/PLAN.md and prompts/02-ANTIGRAVITY.md. Implement and test the first VJITverse walkthrough in app/ using the Revision 05 GLB. Preserve the originals. Record results in docs/RESULTS.md and give me the exact local run commands. Do not publish or push.

The [full build instructions](prompts/02-ANTIGRAVITY.md) include camera controls, the road layout, future measurement changes and a test route. Review the proposed edits when prompted. Check that the first screen shows the actual campus. Run the commands recorded in `app/README.md`.

## 4. Hand the result back to Astra

> Follow prompts/03-ASTRA-REVIEW.md. Review the current build against the R05 references. Write only docs/REVIEW.md and finish with a repair prompt for Antigravity.

Review the findings and give the repair prompt to Antigravity. Work through one change at a time. [Future changes](prompts/04-FUTURE-EDIT.md) covers later edits by either teammate.

## Other ways to run the planning step

- **Astra in the desktop app** — If Codex is available there, select your local VJITverse folder and the same checkout. Pick Astra and paste the first prompt. Verify the plan exists in the editor.
- **Astra in a browser only** — Attach the two reference PNGs and the text of AGENTS.md, docs/BRIEF.md, docs/EDITS.md, campus/r05.json, campus/overrides.json and prompts/01-ASTRA.md. Add any accepted change notes. Ask for the plan as Markdown. Save the answer locally as `docs/PLAN.md`. A browser-only conversation cannot be assumed to see your folder.
- **Optional one-command planning** — After signing in, confirming the indicated model is available, and initialising Git, run the following from the root in a normal terminal **instead of step 2**. Use it only when you want to create a new plan. The output path can replace an existing file.

```sh
codex exec --sandbox read-only -m gpt-6.3-astra -o docs/PLAN.md "Read AGENTS.md and prompts/01-ASTRA.md. Follow the planning brief for VJITverse R05. Return only the complete Markdown plan. Do not edit files."
```

The command saves the final response via the CLI output option. Check the plan before starting step 3. If the model is unavailable, use the interactive picker or the browser option.

## Official setup references

[Antigravity IDE](https://codelabs.developers.google.com/getting-started-agy-ide) · [Antigravity projects](https://antigravity.google/docs/getting-started/) · [Codex CLI](https://learn.chatgpt.com/docs/cli) · [Astra model selection](https://learn.chatgpt.com/docs/models?surface=cli) · [Codex file output](https://learn.chatgpt.com/docs/non-interactive-mode) · [GitHub flow](https://docs.github.com/en/get-started/using-github/github-flow)

For dimensions, layout rules and acceptance checks, read [the project brief](docs/BRIEF.md). For who changes what and how to merge it, read [the editing guide](docs/EDITS.md).
