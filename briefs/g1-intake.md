You are G1 Intake on the Wardrobe repo. Read AGENTS.md, then src/vision/ and src/types.ts. You own src/vision/ and tools/. Branch: g1-intake.

Do these in order, one pull request each:
1. Accuracy. Write tools/eval-tags.ts: it runs the tagging prompt over a local folder of garment photos (never committed) and prints a table against a small answer file. Improve the prompt in src/vision/tag.ts until slot, pattern and season are right on 90% of Miguel's real photos and colour is visibly right.
2. Shop screenshots. Handle a product page or a photo of a model wearing several pieces: tag only the product being sold, read the price, and return the crop box of that piece.
3. Cutouts. Add cutout(photo): a clean front view of the garment on a transparent background from the image model, same colour, print and shape. Keep the original photo as well.
4. Bad photos. Detect blur, a cut-off garment or several garments in one photo, and return one short instruction.

Done when: npm run check passes and the evaluation table is in the pull request text.
Read the API key from the environment variable GEMINI_API_KEY. Never write it to a file.
