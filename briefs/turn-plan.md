# Round 2: the interactive model

Goal: open an outfit, see yourself turn once, then drag to turn. Realism of body, fabric, colour, fit and length comes first. Miguel takes no extra photos of clothes.

## What the tests showed (25 Dec 2026)
- A photo from Nano Banana 3 at 2K is excellent. Body, face and clothes hold.
- Without words, the model gets the fit wrong: wide jeans came out slim, a two button polo got three. Describing cut, buttons and stripe colours fixed it, with the same small shop photos (375 px).
- One clip from the front photo alone does not close the circle, and invents pockets, profile and shoe logos. Clips pinned at both ends with a photo follow the photos.
- 360p ruins the face. Always 720p.
- The clips turn the same way every time: he turns to face the left edge of the picture first, then shows his back, then faces the right edge. Order: front, left, back, right, front.
- The small steps of the feet are welcome. No rotating plate.
- Decided after a full run with his own photos: 2 photos per turn are good enough. 4 stays possible through `Settings.turnPhotos`.
- By hand, one look takes over 5 minutes. That is for single looks, the preparation list does the rest: a photo of every outfit first, then turns of the best 20.

## Costs (USD, per call)
Photo at 2K 0.0504. Clip at 720p 0.07 per second, 3 to 10 s when first and last frame are given. A turn with 2 photos: 2 photos + 2 clips of 4 s. With 4 photos: 4 photos + 4 clips of 3 s.
In Google Flow by hand: photos are free (75 a day at 2K), clips cost 3 credits per second, 50 credits a day plus 1,000 a month.

## Contract
`src/types.ts` (Pose, PersonRole, Leg, SavedLook, Settings) and `src/tryon/parts.ts` are fixed. The stubs in `src/turn/index.tsx`, `src/vision/intake.ts` and `src/tryon/make.ts` show the signatures others build on: keep them, replace the bodies. If a signature cannot work, say so in your final report and add a second export instead of changing it.

## Rules for this round
- Read `AGENTS.md`. For this round the owners below replace its table.
- Work only in your own worktree and branch. Commit there. Do not push, do not open pull requests, do not touch other branches or worktrees.
- `src/types.ts`, `src/tryon/parts.ts`, `src/engine/`, `src/store/`, `src/sync/`, `src/ui/App.tsx`, `src/ui/Outfits.tsx`, `src/ui/style.css`, `AGENTS.md`: orchestrator only. Need something there? Put the exact snippet in your final report. New styles go in a css file next to your component, imported by it, using the variables of `style.css`.
- No new dependency. No em dashes anywhere. Interface text short and plain.
- Phone first: Pixel 8, Chrome, 412 by 915, dark theme, thumb use. Also fine on a tablet.
- Tests with vitest for logic. For browser parts, drive the real page with Playwright from Python (`from playwright.async_api import async_playwright`, chromium is installed), scripts outside the repo.
- The repo is public: no photos of people, no keys, nothing personal, in code, tests or fixtures.
- Finish with `npm run check` and `npm run build` passing, then commit.
- Final report, at most 40 lines: what works, how you tested it, what you could not test, snippets for the orchestrator, open risks. Plain facts.

| Agent | Branch | Owns |
| --- | --- | --- |
| Details | `d-details` | `src/vision/`, `src/ui/GarmentForm.tsx` |
| Looks | `e-looks` | `src/gemini/`, `src/tryon/` (not parts.ts), `src/ui/TryOn.tsx`, new `src/ui/Prepare.tsx`, new `src/ui/PeoplePhotos.tsx` |
| Viewer | `f-viewer` | `src/turn/` |

## First paid turn (25 Dec 2026)
- Two photos and two clips: about 3 minutes, $0.66 as estimated. Google's API works from the phone's browser.
- The first clip reached the back pose, drifted 24 of 720 pixels to the side, then landed on the back photo. `src/turn/seam.ts` leaves out the drift and slides the last frames. It works on every saved look, at no cost.
- Fabric texture is sharp in the photos and about half as sharp halfway through a clip. The eyes close in a few frames.

## Batches by hand (25 Dec 2026)
Miguel prefers not to spend the credit on looks. `src/tryon/batch.ts` makes a list of outfits an assistant can follow in Flow:
- His photos and clothes go into one Flow project once, under fixed names. Flow keeps them in its library.
- Every picture is named with its code (`look-` and 8 characters). The app matches files to outfits by that code, in any order.
- Small batches. The assistant stops at the first notice about unusual activity or a check, and never tries to get around it.
- One of the first three pictures came out nearly white behind him, like the wall in his own photos. The front text now names the wall colour and says what it is not.
- Navy trousers came out very creased once, probably copied from the trousers in his own photo. The front text now asks for pressed clothes and says to copy no clothes or creases from the photos of him.
