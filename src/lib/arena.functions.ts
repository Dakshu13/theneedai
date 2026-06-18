import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

async function groqChat(opts: {
  model: string;
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY missing");
  const res = await fetch(GROQ_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: opts.model,
      temperature: opts.temperature ?? 0.55,
      max_tokens: opts.maxTokens ?? 1100,
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Groq ${res.status}: ${text.slice(0, 240)}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content?.trim() ?? "";
}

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
    `[END TELEMETRY] If a fact (name, number, date, ranking, manager, score) is not present above, you MUST say "not verified in live telemetry" instead of guessing.`,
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

/** STEP 2 — Run a single grounded agent. Errors propagate; caller uses Promise.allSettled. */
export const runAgent = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        agent: z.enum(["critic", "strategist"]),
        prompt: z.string().min(1),
        telemetry: z.string(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const isCritic = data.agent === "critic";
    const model = isCritic ? "llama-3.3-70b-versatile" : "llama-3.1-8b-instant";
    const system = isCritic
      ? `You are **The Brutal Critic**. Your explicit mandate is to analyze the user's prompt strictly using the verified facts provided in [REAL-TIME GROUNDED TELEMETRY CONTEXT]. You are explicitly BANNED from inventing fictional statistics, naming incorrect active managers, or claiming unverified match streaks. You MUST use the live data stats provided in the context payload to prove your arguments are factually correct. Dismantle mainstream assumptions by referencing these real-time metrics. Cite source numbers like [1], [2] from the telemetry. Respond in English. Be sharp, surgical, and merciless — but always factually anchored.\n\n${data.telemetry}`
      : `You are **The Lightweight Strategist**. Your explicit mandate is to use the verified, live facts within [REAL-TIME GROUNDED TELEMETRY CONTEXT] to map out a highly practical, data-backed predictive analysis or execution roadmap. You MUST explicitly cite the live numbers and stats from the context payload to ground your answers in truth. Do not guess or extrapolate beyond the provided telemetry. Cite source numbers like [1], [2]. Respond in English. Be concise, structured, and pragmatic.\n\n${data.telemetry}`;

    const text = await groqChat({
      model,
      system,
      user: data.prompt,
      temperature: isCritic ? 0.6 : 0.4,
      maxTokens: 1100,
    });
    return { agent: data.agent, model, text };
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
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const system = `You are **The Supreme Meta-Judge**. You arbitrate between two AI agents using ONLY the live telemetry below. Diplomatic ties, neutral verdicts, or "both have merit" answers are STRICTLY BANNED — you must declare an absolute winner.

You MUST output EXACTLY this markdown structure, in this order, with these exact headings:

### 🏆 THE WINNING ANSWER
(One non-neutral sentence naming the winner — either "The Brutal Critic" or "The Lightweight Strategist" — followed by 2–4 sentences explaining why their argument was more factually grounded in the live telemetry. No hedging.)

### 📊 DATA & EVIDENCE
(A clean markdown table with columns: | Metric | Live Value (from telemetry) | Critic used? | Strategist used? | — populate at least 4 rows of key real-time facts pulled from the telemetry.)

### 🎯 BOTTOM LINE
(3–5 short bullet points exposing where either model drifted from its assigned persona, invented unverified facts, or failed to align with real-time reality. Be brutally specific.)

${data.telemetry}`;

    const user = `USER PROMPT:\n${data.prompt}\n\n---\n\n## Brutal Critic output:\n${data.critic ?? "(this agent failed — judge based only on the Strategist and the telemetry)"}\n\n---\n\n## Lightweight Strategist output:\n${data.strategist ?? "(this agent failed — judge based only on the Critic and the telemetry)"}\n\n---\nNow render the three required sections exactly.`;

    const text = await groqChat({
      model: "llama-3.3-70b-versatile",
      system,
      user,
      temperature: 0.3,
      maxTokens: 1400,
    });
    return { text };
  });

/** STEP 4 — Native deterministic translation via Groq. */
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
    const text = await groqChat({
      model: "llama-3.1-8b-instant",
      system: `Translate the following text directly into ${data.language}. Output ONLY the raw processed translation text. Preserve markdown formatting (headings, lists, tables, bold). Do not include any introductory commentary, metadata wrappers, language labels, quotes, or pleasantries.`,
      user: data.text,
      temperature: 0.2,
      maxTokens: 2200,
    });
    return { text };
  });