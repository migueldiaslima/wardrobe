# Ask: the buying adviser

Status: plan approved by Miguel on 26 Dec 2026. Nothing about his taste, budget or shops he spends in belongs in this repo. It lives in his answers, on his devices.

## What it does
- Shows him pieces and his own outfits, he says yes, no or not sure, and why not. From that it learns his taste.
- Gives one answer to "what should I buy next", with the reason, three outfits with clothes he owns, and one surprise.
- Useful first while something basic is missing, new and different after that.

## How it works
- `src/agent/ideas.ts`: the catalogue, 106 pieces from plain to daring. No tight cuts. Prices are our own estimates.
- `public/ideas/`: one picture each, drawn by `tools/ideas/draw.py`. A photo under the same name replaces a drawing: add the slug to `KEEP` in that script and raise `PICTURES` in `src/show/bits.tsx`.
- `src/agent/taste.ts`: a small logistic model over plain words (colour, fabric, kind, style, pattern, how pieces sit together, how much it stands out). A reason puts the no on those words only. "I own one" teaches nothing and counts the piece as his.
- `src/agent/advise.ts`: points and outfits from the engine, times taste, plus how new the piece is. All numbers to tune are in `ADVICE`. The season he shops for comes first (the month in two weeks).
- The next card is the one the taste is least sure about, unlike the last few, and one of his own outfits after every two pieces.
- Answers are stored under `taste` and synced as one `taste:` entry each, newest wins. The first answer raises the state in Drive to version 4. Going back to an older wardrobe leaves them alone.
- Everything runs on the device. No key, no request, no cost. The shop buttons only open a search page.

## Steps
1. He adds the clothes that are missing.
2. Cards, advice, surprise, list. Built 26 Dec 2026. He judges the first advice.
3. More shops, the verdict in Shop counts his taste, a budget with a running total.
4. Chat and written reasons with Gemini on a free key from a project without billing.
5. The outfit for the morning, and the week.
