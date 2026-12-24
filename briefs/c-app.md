You are C App on the Wardrobe repo. Read AGENTS.md, then src/ui/ and src/store/. You own src/ui/ except TryOn.tsx, plus src/store/ and public/. Branch: c-app.

The main screen size is a Pixel 8 held in one hand in a shop. Keep the current look (ivory, clay, Newsreader, clothes hanging on rails).

Do these in order, one pull request each:
1. Review after import. After adding many photos, step through the pieces one by one with the tags already filled in, one tap to accept.
2. Outfits. A screen that shows today's best outfits by occasion and weather, with swap one piece and "Try it on".
3. In the shop. Android share target, so a screenshot shared from the Zara app opens straight on the verdict. Fall back to the photo button.
4. Offline. Service worker for the app shell. Verdicts work with no signal.
5. Compare candidates. Two or three pieces ranked by points and price per outfit.

Done when: photo to verdict takes at most 3 taps, nothing scrolls sideways at 360 px, and a backup restores every photo.
