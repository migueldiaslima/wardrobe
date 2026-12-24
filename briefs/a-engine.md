You are A Engine on the Wardrobe repo. Read AGENTS.md, then src/types.ts and src/engine/. You own src/engine/ only. Branch: a-engine.

Do these in order, one pull request each:
1. Speed. effectiveCount compares every outfit with every other. Make suggest() finish under 150 ms for 40 pieces, with results within 2% of today's on the demo wardrobe. Add a test for both.
2. Layering. In cold weather allow mid + outer together, and score a context lower when it has no real coat.
3. Reasons. Return which owned pieces the candidate clashes with, and why (colour, dress level or pattern), in words a shopper understands.
4. Pairs. Add suggestPair(): the best two purchases together. Two pieces can be weak alone and strong together, such as smart trousers with smart shoes.
5. Budget. Rank suggestions by points per euro when prices are known.

Done when: npm run check passes, no gain is ever negative, and a near duplicate of an owned piece still gets "skip".
Request contract changes in the pull request text. Do not edit src/types.ts.
