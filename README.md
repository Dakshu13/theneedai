# theneed.ai

Live demo: https://theneedai.lovable.app

Three AI personas answer the same question from the same live search results. A separate judge call picks the strongest.

## Why I built it
A single chatbot can state old or invented facts in a confident tone. I wanted to see each claim next to the source it came from.

## How it works
1. Tavily searches the web and the results become a short shared fact sheet.
2. Claude Haiku 5.5 answers three times independently, as a critic, a strategist and a visionary.
3. A claim is kept only if its quote appears in the cited source (ignoring spacing and quote style).
4. A separate judge call picks a winner. Debates are saved and can be replayed.

## Limits
- A matching quote does not prove the claim follows from it, or that the source is right.
- The judge is a model too, and its choices have not been evaluated against human ratings.
- All roles use one model, so they can share the same blind spots.
- Model calls are capped per visitor and per day to control cost.

## Stack
TypeScript, React, TanStack Start, Supabase (through Lovable Cloud), Claude API, Tavily, Vitest.
Built with Lovable.
