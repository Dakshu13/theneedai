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

All LLM calls (GPT critic, Claude strategist, Gemini visionary, Meta-Judge, translation) run through `@lovable.dev/ai-gateway` in `src/lib/ai-gateway.server.ts`, not third-party providers like Groq — the managed gateway avoids exhausted third-party free-tier keys. Preserve each selected model's native surface; never send `temperature`, `top_p`, or `max_tokens` to `openai/gpt-6-astra` (rejected).

Saved arena episodes live in Lovable Cloud with anonymous read-only access and privileged server-only writes — public visitors can revisit debates without being able to alter stored verdicts.
- Visitor limit lives in src/lib/usage-limit.server.ts, checked in groundQuery so cached replays stay free; fails open on logging errors.

- Map Gateway failures through `ai-errors.server.ts` for agents, judging, and translation so visitors receive safe recovery guidance; never automatically replay credit refusals or unknown outcomes.
