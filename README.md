# Wardrobe

Phone app that tells you whether a piece of clothing is worth buying for the wardrobe you already own, and shows it on you.

- **Wardrobe:** photograph your clothes, Gemini fills in the details.
- **Shop:** photograph or screenshot a piece and get a verdict: new outfits, coverage added, duplicates, price per outfit.
- **Try on:** a still of you wearing the outfit, then a short turning clip.

Everything is stored in your browser. Optional sync keeps devices the same through a hidden folder in your own Google Drive. Photos leave it only when you ask for tagging or send them for a try-on.

## Run

```
npm install
npm run dev
```

`npm run check` runs types and tests. A push to `main` publishes to GitHub Pages (Settings, Pages, Source: GitHub Actions).

## Structure
See `AGENTS.md` for the architecture and file owners, `briefs/` for the work packages.
