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

All LLM calls (arena agents, Meta-Judge, translation) run through the Lovable AI Gateway (`openai/gpt-6-astra` via `src/lib/ai-gateway.server.ts`), not third-party providers like Groq — third-party free-tier keys run out; the gateway uses the project's own managed key. Never send `temperature`, `top_p`, or `max_tokens` to this model (rejected); bound output length in prompts.
