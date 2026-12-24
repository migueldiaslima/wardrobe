# Wardrobe QA Log

Tested live site: `https://migueldiaslima.github.io/wardrobe/`
Viewports: 390 x 844 and 360 x 740.
Themes: dark mode tested live in browser; light mode tokens (`:root[data-theme=light]` and `@media (prefers-color-scheme: light)`) verified in the deployed stylesheet because the browser harness defaults to dark mode without media emulation and the app has no theme switch in Settings.

## Round 1

| # | Steps | What happened | What should happen | Severity | Owner |
| --- | --- | --- | --- | --- | --- |
| 1 | Open Shop on the sample wardrobe and select `Black tee, heavyweight`. | The report says "Adds 8 outfits and 0.0 points" while Coverage reads "52 to 51", making it look like buying the shirt lowers wardrobe coverage. | Adding a piece should never lower coverage; Coverage should read "52 to 52" and match the reported +0.0 point gain. | annoying | A Engine |
| 2 | Open Wardrobe or Shop, tap any piece (e.g. `Black tee`) to open the bottom sheet form, then tap the dimmed backdrop above the sheet. | Nothing happens. The dialog stays open until tapping Cancel or pressing Escape. | Tapping the dimmed backdrop outside the bottom sheet should close the dialog. | annoying | C App |
| 3 | Open Settings with no Gemini API key, turn on "Allow paid try-on through the API", then switch to Try on. | The checkbox enables with no hint, and Try on silently hides the paid controls ("Dress me" and size picker) without explaining that a key is needed. | Tell the user that paid try-on requires a Gemini API key (either next to the toggle or on the Try on screen). | annoying | B Try-on |
| 4 | Open Try on with the sample wardrobe (no person photo set) at 390 x 844 or 360 x 740 and inspect the "Open Settings" link in the notice. | The `.link` button sets `min-height: 0` and renders at 22.5px tall, well under the 44px touch target height used across the rest of the app. | Give the "Open Settings" action at least a 44px tap target height. | cosmetic | C App |
| 5 | Open Shop at 360 x 740 and look at the candidate switcher above the verdict card. | In the 78px candidate card, "heavyweight" in `Black tee, heavyweight` sits nearly flush against the selection border. | Add enough horizontal breathing room or wrapping so words do not crowd the card border at 360px width. | cosmetic | C App |
| 6 | Open a piece form (`Black tee` or `Describe one`) at 360 x 740. | `Weather` and `Price, optional` sit below the fold behind the sticky Save/Cancel/Remove bar with no visual separator or scroll cue. | Show a clear divider or shadow above the sticky footer so users can tell the form scrolls. | cosmetic | C App |
