# theneed.ai

Live demo: https://theneedai.lovable.app

Three AI personas answer the same question from the same live search results. A separate judge call picks the strongest.

## Why I built it
A single chatbot can state old or invented facts in a confident tone. I wanted to see each claim next to the source it came from.

## How it works
1. Tavily searches the web and the results become a short shared fact sheet.
2. Three Claude models answer independently: Sonnet 5.6 as the critic, Haiku 5.5 as the strategist and Opus 5.6 as the visionary.
3. A claim is kept only if its quote appears in the cited source (ignoring spacing and quote style).
4. Claude Haiku labels whether each quote supports its claim, and each new debate shows its token cost.
5. A separate judge call picks a winner. Debates are saved and can be replayed.

## Limits
- The support labels are a model's judgement and have not yet been compared with human labels. They do not show the source is right.
- The judge is a model too, and its choices have not been evaluated against human ratings.
- All three models come from one family, so they can share blind spots. The judge uses the same model as the critic, which may bias it.
- Model calls are capped per visitor and per day to control cost.

## Stack
TypeScript, React, TanStack Start, Supabase (through Lovable Cloud), Claude API, Tavily, Vitest.
Built with Lovable.
