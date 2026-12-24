You are B Try-on on the Wardrobe repo. Read AGENTS.md, then src/tryon/, src/gemini/ and src/ui/TryOn.tsx. You own exactly those. Branch: b-tryon.

The Google calls were written from the documentation and tested only with mocked replies. Check the current Gemini API docs before changing a request.

Do these in order, one pull request each:
1. First real still. Miguel runs it in the app with his key and reports the result or the error text. Fix until one outfit renders.
2. Fidelity check. After each still, send the result and the garment photos to the tagging model and ask whether every garment is present with the right colour, pattern and length. Retry once with the specific mistake named. Show a small warning if it still fails.
3. Prompt. Merge the winner from the prompt lab (G3) and bump PROMPT_VERSION.
4. Compare. Two looks side by side in the Try on tab, same person, different candidate.
5. Turning clip. Make turnaround() reliable: long waits, file links instead of inline data, and one clear message when Google declines.

Done when: face and body stay recognisable in 4 of 5 stills, no request is paid for twice for the same outfit, and every failure says what to do next.
Budget: ask before spending more than 3 dollars in total.
