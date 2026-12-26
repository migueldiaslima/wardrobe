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
| `src/tryon/`, `src/gemini/`, `src/ui/TryOn.tsx`, `src/ui/look/`, `src/ui/Prepare.tsx`, `src/ui/PeoplePhotos.tsx` | Looks: texts, photos, clips, spending limit, preparation list | Looks |
| `src/turn/` | Clips to frames, the model that turns under the finger | Viewer |
| `src/ui/` (rest) | Forms and panels both designs share. `App.tsx`, `Outfits.tsx`, `style.css` are the old design, at `?old` until Miguel no longer needs it | C App |
| `src/store/`, `public/` | Storage, backup, service worker | C App |
| `src/show/` | The app: all screens of the new design, its data (`useWardrobe.ts`), forecast, line-up | Orchestrator only |
| `src/agent/`, `tools/ideas/`, `public/ideas/` | The buying adviser: catalogue, taste, advice, see `briefs/agent-plan.md` | Orchestrator only |
| `src/cutout/`, `public/models/` | Cutouts of him, his turns and his clothes, made on the device | Orchestrator only |
| `src/sync/`, `src/ui/SyncPanel.tsx` | Sync through the user's own Google Drive | Orchestrator only |
| `src/vision/`, `tools/` | Photo to garment data and details, crops, cutouts | Details |
| `tests/e2e/`, `docs/QA.md` | Browser testing | G2 Tester |

The interactive model (round 2) has its own plan and owners: `briefs/turn-plan.md`.

## Sync
- Only the hidden app folder in Drive (`drive.appdata`). Never ask Google for a wider permission.
- The access pass stays in memory. Never write it to storage. The first tap after opening gets a new one.
- The Gemini key, the paid try-on setting and the monthly limit never leave the device, in a sync or in a backup.
- What each device spent this month does sync, one entry per device written only by that device. The monthly limit is checked against the total.
- Details the app reads by itself get no edit time, so they never win over an edit from another device.
- A look made while a sync runs is left alone by that sync.
- "Could not be read" is never "not there". What is compared, sent or written back is read with `store.sure`, which throws when the storage does not answer. A device that misses a photo never takes it from the others (`complete` in `merge.ts`), and a lost one is looked up in the older versions (`mend` in `sync.ts`).
- A changed photo of a piece gets a new `imageId`, never the old one: cutouts and the sync go by it. The piece keeps its id, so its looks stay.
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

## The new design
- Plan, choices and steps: `briefs/showroom-plan.md`. No picture of him in the repo, also not in a prototype or a test.
- `useWardrobe.ts` holds all data and actions, the screens only show them. `kit.css` styles the shared forms and panels, `show.css` the rest.
- Every screen is a step in the browser history, so the back button of the phone works.
- Cutouts live under `cut:` on the device. After a sync, devices share finished ones as files named after the fingerprint of the photo (`src/sync/cuts.ts`). They are not part of the synced state and never in a backup.
- The forecast sends the coordinates of the city he typed to Open-Meteo and nothing else. Never ask for his location.
- `src/show/stage.ts` moves everything without React. It rests when nothing moves: no endless animation. Styles are only written when they change, and nothing on the way of the figures blurs what is behind it. Both cost the phone its 120 frames per second.

## The adviser
- Nothing about his real taste or budget in this repo. The tests use made up people.
- A word the taste learns comes from `wordsOf` and `wordsOfOutfit` only. Answers keep their words, but `refreshed` takes them anew from the piece as long as it is known.
- No tight cuts in the catalogue.

## Looks
- A look is a front photo plus parts with fixed suffixes, see `src/tryon/parts.ts`. A new part needs a new suffix there, or sync and delete will miss it.
- Paid calls go through `pay()` in `src/tryon/spend.ts` and nowhere else.
- What the picture tests showed is in `briefs/turn-plan.md`. Read it before changing a text or a setting for Google.

## Scoring model
- A shirt with buttons may be worn open over a t-shirt, also at work. Then it is the layer and `openShirt(items)` finds it: both pieces keep the slot `top`, so never assume one top per outfit. Crisp shirts and white on white rank lower.
- An outfit is top + bottom + shoes. In cold weather it also needs a layer or a light jacket. Every pair must score at least 0.45 on colour, dress level and pattern.
- A polo worn as a layer never goes over a top with a collar. A blazer or overshirt over a shirt is fine.
- Coats are light (denim jacket, bomber) or heavy (overcoat, puffer). A light jacket straight over a top is a new outfit. A light jacket over a layer (sweater or open shirt) is no combination of its own, but it makes the outfit partly another one (`jacketOverLayer`), and the verdict shows those outfits. A heavy coat never counts, the app only shows it on the outfit.
- A heavy coat is judged by need: winter outfits it suits that no owned heavy coat suits, divided by all winter outfits with a layer. Over half is buy, a quarter to half is maybe. It may be up to 2 dress levels dressier than the outfit's dressiest piece and at most 1 more casual.
- The headline number is clearly different outfits. Total combinations go in small text.
- Outfits are weighted by how different they are from each other, so a duplicate adds almost nothing.
- In cold weather the top and the layer count equally, because the layer comes off in a heated office. Thin t-shirts count less at work.
- Coverage per occasion and season saturates at two weeks without a repeat.
- A purchase is judged by the coverage points it adds, compared with the best generic purchase available. A skip he will love is a maybe with the reason (`withTaste`), his taste never turns a buy down.
