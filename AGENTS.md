<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

All arena LLM calls (agents, judge, translation) use explicit OpenRouter :free variants through the linked server-side connector in src/lib/openrouter.server.ts; never fall back to paid models or Lovable AI inference. Keep model IDs and labels in src/lib/arena-models.ts so display and execution agree.

Saved arena episodes live in Lovable Cloud with anonymous read-only access and privileged server-only writes — public visitors can revisit debates without being able to alter stored verdicts.
- Visitor limit lives in src/lib/usage-limit.server.ts, checked in groundQuery so cached replays stay free; fails open on logging errors.

- Map OpenRouter failures through `ai-errors.server.ts` for agents, judging, and translation so visitors receive safe recovery guidance; never automatically replay credit refusals or unknown outcomes.
