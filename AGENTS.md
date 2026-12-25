# Wardrobe: rules for every agent

Read this first, then your own brief in `briefs/`.

## Goal
Answer one question in a shop, on a phone, in under a minute: is this piece worth buying for the wardrobe I already own, and how would it look on me?

## Architecture
Static web app, no server. React, TypeScript, Vite. Data and photos stay in the browser (IndexedDB). The browser calls the Gemini API directly with the user's own key.

| Folder | Job | Owner |
| --- | --- | --- |
| `src/types.ts` | Shared contract | Orchestrator only |
| `src/engine/` | Outfits, coverage score, purchase verdict, suggestions | A Engine |
| `src/tryon/`, `src/gemini/`, `src/ui/TryOn.tsx` | Try-on stills, turning clip, Google client | B Try-on |
| `src/ui/` (rest), `src/store/`, `public/` | Screens, storage, backup | C App |
| `src/sync/`, `src/ui/SyncPanel.tsx` | Sync through the user's own Google Drive | Orchestrator only |
| `src/vision/`, `tools/` | Photo to garment data, cutouts | G1 Intake |
| `tests/e2e/`, `docs/QA.md` | Browser testing | G2 Tester |

The interactive model (round 2) has its own plan and owners: `briefs/turn-plan.md`.

## Sync
- Only the hidden app folder in Drive (`drive.appdata`). Never ask Google for a wider permission.
- The access pass stays in memory. Never write it to storage. The first tap after opening gets a new one.
- The Gemini key and the "Allow paid" setting never leave the device.
- Buttons that open a picker, the share menu or the clipboard carry `data-own`, so the first tap is not used for the sync.

## Rules
1. Edit only files you own. To change anything else, write the request in your pull request text.
2. One branch per brief, named after it (`a-engine`, `g1-intake`). Small pull requests into `main`, at least one before each gate.
3. Run `npm install` once in a new clone or worktree. `npm run check` and `npm run build` pass before you push.
4. No new dependency without asking the orchestrator.
5. Never commit photos, API keys or wardrobe backups. This repo is public.
6. Model ids live only in `src/gemini/client.ts`.
7. Zero spend. Default features use free-tier models or the user's Google AI Pro apps. Anything that costs money sits behind the "Allow paid" setting.
8. Interface text is short and plain. No em dashes anywhere, in text, code or docs.
9. If you cannot open a pull request from your machine, push the branch and say so. The orchestrator opens it.
10. Stuck for more than 10 minutes: push what works, describe the blocker in the pull request, move to the next item.

## Who decides
Never ask Miguel questions and never wait for his answer. He talks only to the orchestrator.
- You choose anything inside your own files. Take the simplest option that fits the brief and say what you chose.
- Put questions for the orchestrator in the pull request text under `For the orchestrator`, with the default you went ahead with. Keep working.
- Answers come as pull request comments and as commits on `main`. Fetch `main` before each new item.
- Later items go on stacked branches (`c-app-2`, `c-app-3`), one pull request each, pushed as soon as they pass. The orchestrator merges in order with merge commits, never squash.
- When the brief is finished, stop with a three line summary. Do not offer choices.

## Scoring model
- An outfit is top + bottom + shoes. In cold weather it also needs a layer or a light jacket. Every pair must score at least 0.45 on colour, dress level and pattern.
- A polo worn as a layer never goes over a top with a collar. A blazer or overshirt over a shirt is fine.
- Coats are light (denim jacket, bomber) or heavy (overcoat, puffer). A light jacket straight over a top is a new outfit. A light jacket over a layer, and any heavy coat, is not: the app shows it on the outfit and never counts it.
- A heavy coat is judged by need: winter outfits it suits that no owned heavy coat suits, divided by all winter outfits with a layer. Over half is buy, a quarter to half is maybe. It may be up to 2 dress levels dressier than the outfit's dressiest piece and at most 1 more casual.
- The headline number is clearly different outfits. Total combinations go in small text.
- Outfits are weighted by how different they are from each other, so a duplicate adds almost nothing.
- In cold weather the top and the layer count equally, because the layer comes off in a heated office. Thin t-shirts count less at work.
- Coverage per occasion and season saturates at two weeks without a repeat.
- A purchase is judged by the coverage points it adds, compared with the best generic purchase available.
