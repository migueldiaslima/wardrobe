# Redesign: the showroom

Status: approved by Miguel on 25 Dec 2026. The prototype holds photos of him, so it never goes into this repo.

## What he chose (25 Dec 2026)
- Digital showroom, liquid glass, fashion magazine. Not the Anthropic look of his other projects. Clean tones, clean type.
- First screen: today's outfit on him. A line-up in depth, swipe for today's options, zoom out for the week.
- Tap turns him, double tap shows the pieces. The ring on the floor turns him by hand.
- The headline stands still while the outfits move. The others stand close and nearly as large.
- One line-up never mixes cold and warm outfits.
- Two colour styles, as a choice in Settings: sand, or taken from the outfit.
- Phone and tablet first. Planning the week and the agent come later, "Ask" only keeps its place.

- Cold or warm comes from the forecast for a city he types (Open-Meteo, free, no key, needs a credit line). No location access. Always changeable by hand, and by month without a city or a connection.

## Steps
1. Cutouts on the device: him in every look, every frame of a turn, every piece. A 4.5 MB model did it nearly as well as the 180 MB one in a first test. To prove on his phone: hair, speed, storage. This decides whether the rest is possible, so it goes first.
2. Today: stage, line-up, turn, week, occasion and weather.
3. Wardrobe and the piece view. Shop and the verdict.
4. Settings, adding and checking pieces, try-on by hand, preparation list in the new style.
5. Test on phone and tablet sizes with the old data, then switch over in one release. The old app stays online until then.

## Where it stands
- Steps 1 to 4 are built and the new design is the app since 26 Dec 2026. The old one stays at `?old`, linked from Settings, until he says it can go. Still open from step 5: his own test on the phone and the tablet.
- The model looks five times at a photo and four times at a frame of a turn. All three views of the feet are needed: without the wide one up to 5% of him is missing in some frames, without the narrow ones light shoes go.
- The model runs on the graphics chip (WebGPU). On his PC one look takes 26 ms instead of 1.3 s, with the same result. Every device first has to recognise a test oval, else the processor does it.
- The runtime is 29 MB, 7 MB over the network, once. The service worker keeps it for use without a connection.
- His first test, 26 Dec 2026: Pixel 8 8.5 s a photo and 475 s for a turn, tablet 4.9 s and 338 s. That is the speed of the processor, so the graphics chip was not used there. Settings, This device, now says why.
- Tried and dropped: the model in 8 bit. 1.75 times faster on the processor, but 7% of the mask wrong on average.

## Stays as it is
Engine, sync, spending limit, storage of pieces and looks. No server, no new cost.
