You are Looks on the Wardrobe repo. Read AGENTS.md and briefs/turn-plan.md first, then src/tryon/, src/gemini/, src/ui/TryOn.tsx.

You build the part that makes looks, in one tap with Google credit, or by hand in Google Flow for free. Both routes stay complete: Miguel has not decided about the credit yet, and `allowPaid` stays off by default.

1. **Identity.** New looks use `look:v2:<front person photo id>:<sorted garment ids>`. Ids of photos contain colons, ids of garments do not. Adding a side photo of him must not hide looks already made. Old `look:v1:...` looks stay visible in the gallery and as a fallback. `deleteLook` removes every part in `PARTS`. A new front photo removes all other parts, a new photo of another pose removes the legs that touch it.
2. **Texts.** Build them from the garments: name, fit, `details` when present. Proven wording is below: keep its structure. Garments in wearing order. A polo layer over a t-shirt says the t-shirt is visible only at the neck. One function per pose, one for the clip.
3. **`findLook`, `makePhoto`, `makeTurn`** in `src/tryon/make.ts`. For each pose send the matching photo of him: front uses front, turned and face; back uses the new front look plus his back photo; left and right use the new front look plus his side photo of that side. Without that photo, use the front look alone and still work. Roles come from `Settings.personRoles`, else by order front, turned, face. Garment photos go with every photo call. `makeTurn` reuses what exists, resumes after an interruption, saves after every step, and turns every clip into frames with `clipToLeg` from `src/turn` (a stub in your branch: mock it in tests). Never store the raw clip once the frames are saved.
4. **Clips through the API.** Read https://aistudio.google.com/docs/omni and the Interactions API pages it links before coding. First and last frame, 720p, 9:16, 4 s for 2 photos and 3 s for 4. A phone can lose the connection while a paid clip is being made: if the API can run in the background and be asked again by id, use that and remember the id, so a finished clip is never paid twice.
5. **Money.** `src/tryon/spend.ts`: a ledger per calendar month on this device, an estimate before each action, and a hard stop at `Settings.monthlyLimit` (default 10). Count a call when Google accepted it. Google is prepaid: a 402 or a used up quota stops everything with a clear sentence. Nothing may start a paid call without `allowPaid`, checked inside make.ts and not only in the interface.
6. **By hand in Flow.** For the outfit on screen, a short guided list: front photo, back photo (sides when 4), then each clip. Each step has: the exact settings to pick in Flow (agent off; Image, Nano Banana 3, 9:16, 2K, x1; or Video, Frames, Omni Flash 1.2, 4 s or 3 s, 720p, 9:16, x1), Share the photos for this step, Copy the text, Add the result. For clips, the start and end photo are downloaded with clear file names, because Flow frames only work on its website. Miguel was confused before by which photo goes in which step and by one clip versus several: name the files `1-you-front.jpg`, `4-polo.jpg`, `start-front.jpg`, `end-back.jpg`, and say what each step produces. Keep "Send to Gemini", "Paste the picture" and the share target working for the front photo.
7. **Redo.** Any photo can be made again with an optional sentence ("the loop is on the other leg"), which is added to the text once.
8. **`Prepare.tsx`**, the preparation list: `export function Prepare({ garments, outfits, settings }: { garments: Garment[]; outfits: Outfit[]; settings: Settings })`. `outfits` arrives in the order worth making. Work order: front photo of the first 20, turns of the first 20, then front photos of the rest. Shows done and total, this month's spend and limit, what it is making now, Start and Pause. Skips what exists, one job at a time, keeps the screen awake while it runs (Wake Lock, released on pause), stops on the limit, on being offline, or after 3 failures in a row, and continues later from what is saved. The number 20 is a constant. Logic in `src/tryon/prepare.ts`, tested without React.
9. **`PeoplePhotos.tsx`**: `export function PeoplePhotos({ settings, save }: { settings: Settings; save: (s: Settings) => void })`. His photos by role: front, slightly turned, face, back, left side, right side. Shows which are missing and what each is for, add, replace, remove. Up to 6. Shrink to 1600 px. Replaces the "Photos of you" panel in Settings, so export only the inside of the panel.
10. **`TryOn.tsx`**: shows the look with `<Turn>` from `src/turn` (stub in your branch), or the still, or the old clip. If only a look without the coat exists, show it with "Shown without the parka" and the way to make it with the coat. Split the file: it is too long already. Keep outfit board, compare and gallery.

Proven front text, for a white tee, a striped polo, wide jeans and sneakers:

    Photorealistic full-body studio photo of the man in the attached photos, facing the camera, arms relaxed slightly away from the body. He wears exactly the attached clothes.
    Polo: worn over the t-shirt, loose boxy fit, dropped shoulders, short placket with two buttons, five thin stripes in bright green and pale yellow.
    T-shirt: white, visible only at the neck.
    Jeans: very wide, baggy, straight from hip to hem, no taper. Wide hems fall over the top of the sneakers. Very dark brown denim, white contrast stitching.
    Sneakers: off-white leather, exact logos from the photo.
    Keep his face, height and body exactly. Do not slim the clothes. Warm beige studio background, soft light, head to shoes in frame, no text.

Proven back text:

    The same man in the same outfit, same studio, light, camera distance and size in frame, now seen exactly from behind. The jeans are equally wide, baggy and straight, with the same length. The polo is equally loose, with the same stripes. Head to shoes in frame, no text.

Proven clip text, with start and end photo:

    He turns slowly and smoothly on the spot. Locked camera, constant speed, no motion blur. Face, body, clothes, stripes and fabric texture stay identical from every angle. Same background, no cuts, no text, no speech.

Add for clips: which way he turns, eyes open and looking ahead of himself, about half or a quarter of a full turn. The wording must fit any person and any clothes, not only this example.

Tests: identity and fallback, texts, resume, spending stop, no paid call without permission, background clip recovery, preparation order. Mock fetch. No real API calls: you have no key.
