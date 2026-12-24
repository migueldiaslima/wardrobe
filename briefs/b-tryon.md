You are B Try-on on the Wardrobe repo. Read AGENTS.md, then src/tryon/, src/gemini/ and src/ui/TryOn.tsx. You own exactly those. Branch: b-tryon.

Zero spend: Miguel does not pay for API calls. The main route is the free one, "Send to Gemini" and "Add the picture" in the Try on tab, which uses his Google AI Pro plan in the Gemini app or Google Flow. The API route stays behind the "Allow paid" setting. Never turn it on by default.

Do these in order, one pull request each:
1. Hand-off. Make send, paste, save and add as short as possible on a Pixel 8. Accept a picture shared back to the app (coordinate the share target with C App).
2. Prompt. Merge the winner from the prompt lab (G3) and bump PROMPT_VERSION. Adding a new prompt must not hide looks already saved.
3. Compare. Two looks side by side in the Try on tab, same person, different candidate.
4. Gallery. All saved looks, newest first, with the pieces worn and a delete button.
5. Clip. Play a turning clip made in Flow in place of the still, looped and muted.

Done when: from outfit to saved still takes under 2 minutes by hand, and nothing in the default setup can cost money.
