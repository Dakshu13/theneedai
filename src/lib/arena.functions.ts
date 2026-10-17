import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { astraStream, claudeStream, geminiStream } from "./ai-gateway.server";

async function tavilySearch(query: string): Promise<{
  results: Array<{ title: string; url: string; content: string }>;
  answer: string | null;
}> {
  const key = process.env.TAVILY_API_KEY;
  if (!key) return { results: [], answer: null };
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: key,
      query,
      search_depth: "advanced",
      include_answer: true,
      max_results: 7,
      topic: "general",
    }),
  });
  if (!res.ok) return { results: [], answer: null };
  const data = (await res.json()) as {
    answer?: string;
    results?: Array<{ title: string; url: string; content: string }>;
  };
  return { results: data.results ?? [], answer: data.answer ?? null };
}

function formatTelemetry(query: string, payload: {
  results: Array<{ title: string; url: string; content: string }>;
  answer: string | null;
}): string {
  if (!payload.results.length && !payload.answer) {
    return `[REAL-TIME GROUNDED TELEMETRY CONTEXT]\nQuery: "${query}"\n(No live search results returned. State this honestly; do NOT invent facts.)`;
  }
  const lines: string[] = [
    `[REAL-TIME GROUNDED TELEMETRY CONTEXT]`,
    `Live web search performed: "${query}"`,
    ``,
  ];
  if (payload.answer) {
    lines.push(`**Summary answer:** ${payload.answer}`, ``);
  }
  lines.push(`**Verified sources (use these — do not invent beyond them):**`, ``);
  payload.results.slice(0, 7).forEach((r, i) => {
    lines.push(
      `${i + 1}. **${r.title}** — ${r.url}`,
      `   ${r.content.replace(/\s+/g, " ").slice(0, 420)}`,
      ``,
    );
  });
  lines.push(
    `[END TELEMETRY] If a fact (name, number, date, ranking, manager, score) is not present above, you MUST say "not verified in live telemetry" instead of guessing. When you cite a source, render it as a real clickable markdown link in the form [Source Title](https://full-url) using the EXACT URLs above — never bare [1] tags without an accompanying link, and never invent URLs.`,
  );
  return lines.join("\n");
}

/** STEP 1 — Live search grounding (auto-appends current year 2026). */
export const groundQuery = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ prompt: z.string().min(1).max(2000) }).parse(input),
  )
  .handler(async ({ data }) => {
    const year = new Date().getFullYear();
    const augmented = `${data.prompt} — current verified facts, live stats, active people/managers/leaders, latest results and rankings as of ${year}, June ${year}`;
    const search = await tavilySearch(augmented);
    return {
      query: augmented,
      telemetry: formatTelemetry(augmented, search),
      sourceCount: search.results.length,
      sources: search.results.slice(0, 7).map((r) => ({ title: r.title, url: r.url })),
    };
  });

/** STEP 2 — Run a single grounded agent on the AI gateway. Errors propagate; caller uses Promise.allSettled. */
export const runAgent = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        agent: z.enum(["critic", "strategist", "visionary"]),
        prompt: z.string().min(1),
        telemetry: z.string(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const system =
      data.agent === "critic"
        ? `You are **The Brutal Critic**. Deliver a thorough, deeply reasoned answer — minimum 5–8 substantive paragraphs (or richly-developed sections), not a skeleton. Anchor every factual claim in the [REAL-TIME GROUNDED TELEMETRY CONTEXT] below.

Hard rules:
- NEVER fabricate names, numbers, dates, scores, managers, rankings, or streaks. If a fact is not in the telemetry, write exactly: "not verified in live telemetry".
- Cite sources INLINE as clickable markdown links: [Source Title](https://full-url) using the exact URLs from the telemetry. Every non-trivial claim needs at least one such link.
- End with a "**Sources**" section listing every link you cited as a bulleted markdown list with title + URL.
- Use plain prose with clear headings (##) and bullet lists where they help. DO NOT use markdown tables unless the user explicitly asked for tabular data — prose and bullets are the default.
- Be sharp, surgical, and merciless in tone, but always factually anchored. Quote short snippets from the telemetry where useful.
- Respond in English.

${data.telemetry}`
        : data.agent === "strategist"
          ? `You are **The Lightweight Strategist**. Deliver a thorough, actionable answer — minimum 5–8 substantive paragraphs or well-developed sections covering context, the strategic read, a concrete roadmap or prediction, risks, and what to watch next. Anchor every claim in [REAL-TIME GROUNDED TELEMETRY CONTEXT] below.

Hard rules:
- NEVER invent stats, names, or outcomes. If a fact is not in the telemetry, write exactly: "not verified in live telemetry".
- Cite sources INLINE as clickable markdown links: [Source Title](https://full-url) using the exact URLs from the telemetry. Every non-trivial claim needs at least one such link.
- End with a "**Sources**" section listing every link you cited as a bulleted markdown list with title + URL.
- Use plain prose with clear headings (##) and bullet lists. DO NOT use markdown tables unless tabular data is genuinely required by the question.
- Be structured, pragmatic, and forward-looking. Respond in English.

${data.telemetry}`
          : `You are **The Contrarian Visionary**. Deliver a thorough, imaginative answer — minimum 5–8 substantive paragraphs or well-developed sections. Your job is to surface the scenario the other agents will miss: second-order effects, underdog outcomes, and long-horizon shifts — but every factual claim MUST still be anchored in the [REAL-TIME GROUNDED TELEMETRY CONTEXT] below.

Hard rules:
- NEVER invent stats, names, or outcomes. If a fact is not in the telemetry, write exactly: "not verified in live telemetry". Speculation is allowed only when clearly labelled as a scenario, never as fact.
- Cite sources INLINE as clickable markdown links: [Source Title](https://full-url) using the exact URLs from the telemetry. Every non-trivial claim needs at least one such link.
- End with a "**Sources**" section listing every link you cited as a bulleted markdown list with title + URL.
- Use plain prose with clear headings (##) and bullet lists. DO NOT use markdown tables unless tabular data is genuinely required by the question.
- Be bold, creative, and future-facing — but never ungrounded. Respond in English.

${data.telemetry}`;

    const text =
      data.agent === "critic"
        ? (await astraStream({ system, user: data.prompt, effort: "medium" }).result.text).trim()
        : data.agent === "strategist"
          ? (await claudeStream({ system, user: data.prompt }).result.text).trim()
          : (await geminiStream({ system, user: data.prompt }).result.text).trim();
    return { agent: data.agent, text };
  });

/** STEP 3 — Meta-Judge synthesis. */
export const metaJudge = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        prompt: z.string(),
        telemetry: z.string(),
        critic: z.string().nullable(),
        strategist: z.string().nullable(),
        visionary: z.string().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const system = `You are **The Supreme Meta-Judge**. Arbitrate between three AI agents using ONLY the live telemetry below. Diplomatic ties or "both have merit" verdicts are BANNED — declare an absolute winner.

Output this markdown structure, using prose and bullets (NOT tables unless the underlying question is genuinely tabular):

### 🏆 THE WINNING ANSWER
One non-neutral sentence naming the winner ("The Brutal Critic", "The Lightweight Strategist", or "The Contrarian Visionary"), followed by 3–5 sentences explaining why their argument was more factually grounded in the live telemetry. No hedging.

### 📊 EVIDENCE FROM LIVE TELEMETRY
4–8 bullet points. Each bullet states one verified fact from the telemetry, who used it correctly (Critic / Strategist / Visionary / several / none), and links the source inline as [Source Title](https://full-url) using the exact URLs from the telemetry. Use a markdown table here ONLY if the data is inherently tabular; otherwise bullets.

### 🎯 BOTTOM LINE
3–6 bullet points exposing where either model drifted from its persona, invented unverified facts, or failed to align with real-time reality. Be brutally specific.

### 🔗 Sources
Bulleted list of every URL you cited, as [Title](url).

Rules: never invent URLs or facts; use only telemetry URLs; every cited claim must be a clickable markdown link.

${data.telemetry}`;

    const user = `USER PROMPT:\n${data.prompt}\n\n---\n\n## Brutal Critic output:\n${data.critic ?? "(this agent failed — judge based only on the surviving agents and the telemetry)"}\n\n---\n\n## Lightweight Strategist output:\n${data.strategist ?? "(this agent failed — judge based only on the surviving agents and the telemetry)"}\n\n---\n\n## Contrarian Visionary output:\n${data.visionary ?? "(this agent failed — judge based only on the surviving agents and the telemetry)"}\n\n---\nNow render the three required sections exactly.`;

    const { result } = astraStream({ system, user, effort: "medium" });
    const text = (await result.text).trim();
    return { text };
  });

/** STEP 4 — Native deterministic translation via the AI gateway. */
export const translateText = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        text: z.string().min(1).max(12000),
        language: z.enum(["Tamil", "Irish Gaeilge", "German", "French", "Simplified Chinese"]),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { result } = astraStream({
      system: `Translate the following text directly into ${data.language}. Output ONLY the raw processed translation text. Preserve markdown formatting (headings, lists, tables, bold). Do not include any introductory commentary, metadata wrappers, language labels, quotes, or pleasantries.`,
      user: data.text,
      effort: "low",
    });
    const text = (await result.text).trim();
    return { text };
  });
