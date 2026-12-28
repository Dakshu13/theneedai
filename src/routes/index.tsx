import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useState, useRef, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Send,
  Swords,
  Brain,
  Crown,
  Loader2,
  AlertTriangle,
  RotateCcw,
  Radar,
  Sparkles,
  Play,
} from "lucide-react";

import {
  findCachedEpisode,
  groundQuery,
  listEpisodes,
  runAgent,
  metaJudge,
  saveEpisode,
  translateText,
  checkSupport,
} from "@/lib/arena.functions";
import { AGENT_MODELS } from "@/lib/arena-models";
import {
  agentResponseToMarkdown,
  addReceipts,
  type Receipt,
  judgeVerdictToMarkdown,
  type AgentResponse,
  type AgentResponses,
  type Episode,
  type FactSheet,
} from "@/lib/arena-schemas";
import { applySupport } from "@/lib/support";

const episodesQueryOptions = queryOptions({
  queryKey: ["arena-episodes"],
  queryFn: () => listEpisodes(),
});

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(episodesQueryOptions),
  head: () => ({
    meta: [
      { title: "theneed.ai — Adversarial Arena" },
      {
        name: "description",
        content:
          "Three AI personas answer from the same live web sources, then a separate judge call picks the strongest answer.",
      },
      { property: "og:title", content: "theneed.ai — Adversarial AI Arena" },
      {
        property: "og:description",
        content:
          "Three AI personas debate with quoted evidence, clickable sources, saved debates and one Meta-Judge verdict.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Arena,
});

type AgentState = {
  status: "idle" | "running" | "ok" | "error";
  text: string;
  error?: string;
  translatedTo?: string | null;
  translating?: boolean;
  translateError?: string | null;
  original?: string;
};

type JudgeState = {
  status: "idle" | "running" | "ok" | "error";
  text: string;
  original: string;
  error?: string;
  translatedTo?: string | null;
  translating?: boolean;
  translateError?: string | null;
};

type Turn = {
  id: string;
  episodeNumber: number | null;
  prompt: string;
  phase: "grounding" | "agents" | "judge" | "done";
  factSheet: FactSheet;
  critic: AgentState;
  strategist: AgentState;
  visionary: AgentState;
  judge: JudgeState;
  cached?: boolean;
  persistenceError?: string;
  receipt?: Receipt;
  supportNote?: string;
};

const LANGS = [
  { label: "Tamil", flag: "🇮🇳", key: "Tamil" as const },
  { label: "Gaeilge", flag: "🇮🇪", key: "Irish Gaeilge" as const },
  { label: "Deutsch", flag: "🇩🇪", key: "German" as const },
  { label: "Français", flag: "🇫🇷", key: "French" as const },
  { label: "中文", flag: "🇨🇳", key: "Simplified Chinese" as const },
];

const EXAMPLES = [
  "Who actually wins the 2026 FIFA World Cup based on current form?",
  "Is NVIDIA still the safest AI infrastructure bet for the next 12 months?",
  "Should a Dublin MSc grad join a startup or Big Tech in 2026?",
  "Will Apple Vision Pro 2 outsell Meta Quest 4 this year?",
];

function savedAgentState(response: AgentResponse | null, factSheet: FactSheet): AgentState {
  if (!response) {
    return { status: "error", text: "", error: "This agent did not return a validated answer." };
  }
  const markdown = agentResponseToMarkdown(response, factSheet);
  return { status: "ok", text: markdown, original: markdown };
}

function episodeToTurn(episode: Episode, cached = false): Turn {
  const judgeMarkdown = episode.verdict
    ? judgeVerdictToMarkdown(episode.verdict, episode.factSheet)
    : "";
  return {
    id: episode.id,
    episodeNumber: episode.episodeNumber,
    prompt: episode.prompt,
    phase: "done",
    factSheet: episode.factSheet,
    receipt: episode.agentResponses.receipt,
    critic: savedAgentState(episode.agentResponses.critic, episode.factSheet),
    strategist: savedAgentState(episode.agentResponses.strategist, episode.factSheet),
    visionary: savedAgentState(episode.agentResponses.visionary, episode.factSheet),
    judge: episode.verdict
      ? { status: "ok", text: judgeMarkdown, original: judgeMarkdown }
      : { status: "error", text: "", original: "", error: "No complete verdict was saved." },
    cached,
  };
}

function Arena() {
  const findCached = useServerFn(findCachedEpisode);
  const ground = useServerFn(groundQuery);
  const agent = useServerFn(runAgent);
  const judge = useServerFn(metaJudge);
  const save = useServerFn(saveEpisode);
  const translate = useServerFn(translateText);
  const check = useServerFn(checkSupport);
  const { data: savedEpisodes } = useSuspenseQuery(episodesQueryOptions);

  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>(() => savedEpisodes.map((episode) => episodeToTurn(episode, true)));
  const composerRef = useRef<HTMLInputElement>(null);

  const updateTurn = useCallback((id: string, patch: Partial<Turn>) => {
    setTurns((prev) => prev.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)));
  }, []);

  const run = useCallback(
    async (q: string) => {
      if (!q.trim() || busy) return;
      setBusy(true);
      setPrompt("");
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const newTurn: Turn = {
        id,
        episodeNumber: null,
        prompt: q,
        phase: "grounding",
        factSheet: [],
        critic: { status: "running", text: "" },
        strategist: { status: "running", text: "" },
        visionary: { status: "running", text: "" },
        judge: { status: "idle", text: "", original: "" },
      };
      setTurns((prev) => [newTurn, ...prev]);
      const finish = () => {
        setBusy(false);
        setTimeout(() => composerRef.current?.focus(), 30);
      };
      requestAnimationFrame(() => {
        document.getElementById(`turn-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });

      try {
        const cached = await findCached({ data: { prompt: q } });
        if (cached) {
          setTurns((prev) => prev.map((turn) => (turn.id === id ? episodeToTurn(cached, true) : turn)));
          finish();
          return;
        }
      } catch (error) {
        // A cache outage must not block a fresh debate.
        console.error(error);
      }

      let factSheet: FactSheet;
      try {
        const grounded = await ground({ data: { prompt: q } });
        factSheet = grounded.factSheet;
        updateTurn(id, { factSheet, phase: "agents" });
      } catch (error) {
        const message = errMsg(error);
        updateTurn(id, {
          critic: { status: "error", text: "", error: message },
          strategist: { status: "error", text: "", error: message },
          visionary: { status: "error", text: "", error: message },
          phase: "done",
        });
        finish();
        return;
      }

      const [criticResult, strategistResult, visionaryResult] = await Promise.allSettled([
        agent({ data: { agent: "critic", prompt: q, factSheet } }),
        agent({ data: { agent: "strategist", prompt: q, factSheet } }),
        agent({ data: { agent: "visionary", prompt: q, factSheet } }),
      ]);
      const responses: AgentResponses = {
        critic: criticResult.status === "fulfilled" ? criticResult.value.response : null,
        strategist: strategistResult.status === "fulfilled" ? strategistResult.value.response : null,
        visionary: visionaryResult.status === "fulfilled" ? visionaryResult.value.response : null,
      };
      const stateFor = (response: AgentResponse | null, reason: unknown): AgentState => {
        if (!response) return { status: "error", text: "", error: errMsg(reason) };
        const markdown = agentResponseToMarkdown(response, factSheet);
        return { status: "ok", text: markdown, original: markdown };
      };
      updateTurn(id, {
        critic: stateFor(responses.critic, criticResult.status === "rejected" ? criticResult.reason : null),
        strategist: stateFor(responses.strategist, strategistResult.status === "rejected" ? strategistResult.reason : null),
        visionary: stateFor(responses.visionary, visionaryResult.status === "rejected" ? visionaryResult.reason : null),
      });

      if (!responses.critic && !responses.strategist && !responses.visionary) {
        updateTurn(id, { phase: "done" });
        finish();
        return;
      }

      updateTurn(id, {
        phase: "judge",
        judge: { status: "running", text: "", original: "" },
      });
      let verdict: Episode["verdict"] = null;
      // The judge sees the unlabelled answers, so the checker cannot sway it.
      const [judged, checked] = await Promise.allSettled([
        judge({ data: { prompt: q, factSheet, responses } }),
        check({ data: { responses } }),
      ]);
      if (judged.status === "fulfilled") {
        verdict = judged.value.verdict;
        const markdown = judgeVerdictToMarkdown(verdict, factSheet);
        updateTurn(id, { judge: { status: "ok", text: markdown, original: markdown } });
      } else {
        updateTurn(id, {
          judge: { status: "error", text: "", original: "", error: errMsg(judged.reason) },
        });
      }

      let finalResponses = responses;
      if (checked.status === "fulfilled") {
        finalResponses = applySupport(responses, checked.value.results);
        updateTurn(id, {
          critic: stateFor(finalResponses.critic, criticResult.status === "rejected" ? criticResult.reason : null),
          strategist: stateFor(finalResponses.strategist, strategistResult.status === "rejected" ? strategistResult.reason : null),
          visionary: stateFor(finalResponses.visionary, visionaryResult.status === "rejected" ? visionaryResult.reason : null),
        });
      } else {
        updateTurn(id, { supportNote: "Claim support was not checked for this debate." });
      }
      const receipt = addReceipts([
        ...[criticResult, strategistResult, visionaryResult].map((result) =>
          result.status === "fulfilled" ? result.value.receipt : undefined,
        ),
        judged.status === "fulfilled" ? judged.value.receipt : undefined,
        checked.status === "fulfilled" ? checked.value.receipt : undefined,
      ]);
      finalResponses = { ...finalResponses, receipt };
      updateTurn(id, { receipt });

      // Only complete debates are saved, so visitors never replay error cards.
      if (!responses.critic || !responses.strategist || !responses.visionary || !verdict) {
        updateTurn(id, { phase: "done" });
        finish();
        return;
      }

      try {
        const saved = await save({ data: { prompt: q, factSheet, responses: finalResponses, verdict } });
        updateTurn(id, { episodeNumber: saved.episodeNumber, phase: "done" });
      } catch (error) {
        updateTurn(id, { phase: "done", persistenceError: errMsg(error) });
      }
      finish();
    },
    [agent, busy, check, findCached, ground, judge, save, updateTurn],
  );

  const translateAgent = useCallback(
    async (
      turnId: string,
      which: "critic" | "strategist" | "visionary",
      lang: (typeof LANGS)[number] | null,
    ) => {
      const turn = turns.find((t) => t.id === turnId);
      if (!turn) return;
      const target = turn[which];
      if (target.status !== "ok") return;
      const apply = (next: AgentState) => updateTurn(turnId, { [which]: next });

      if (!lang) {
        apply({ ...target, text: target.original ?? target.text, translatedTo: null });
        return;
      }
      apply({ ...target, translating: true, translateError: null });
      try {
        const { text } = await translate({
          data: { text: target.original ?? target.text, language: lang.key },
        });
        apply({
          ...target,
          text,
          original: target.original ?? target.text,
          translatedTo: lang.label,
          translating: false,
          translateError: null,
        });
      } catch (e) {
        apply({ ...target, translating: false, translateError: "Translation failed. Please try again." });
        console.error(e);
      }
    },
    [translate, turns, updateTurn],
  );

  const translateJudge = useCallback(
    async (turnId: string, lang: (typeof LANGS)[number] | null) => {
      const turn = turns.find((t) => t.id === turnId);
      if (!turn || turn.judge.status !== "ok") return;
      if (!lang) {
        updateTurn(turnId, {
          judge: { ...turn.judge, text: turn.judge.original, translatedTo: null },
        });
        return;
      }
      updateTurn(turnId, { judge: { ...turn.judge, translating: true, translateError: null } });
      try {
        const { text } = await translate({
          data: { text: turn.judge.original, language: lang.key },
        });
        updateTurn(turnId, {
          judge: { ...turn.judge, text, translatedTo: lang.label, translating: false, translateError: null },
        });
      } catch (e) {
        updateTurn(turnId, {
          judge: { ...turn.judge, translating: false, translateError: "Translation failed. Please try again." },
        });
        console.error(e);
      }
    },
    [translate, turns, updateTurn],
  );

  useEffect(() => {
    composerRef.current?.focus();
  }, []);

  const hasTurns = turns.length > 0;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteNav />
      <Hero />
      <ProblemStrip />
      <HowItWorks />
      <ComparisonTable />

      <section id="episodes" className="relative scroll-mt-20 border-t border-white/5 px-4 pb-40 pt-16 md:px-10">
        <div id="arena" className="mx-auto max-w-7xl space-y-12">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-[var(--brand-accent)]">Episode archive</p>
            <h2 className="mt-2 font-display text-4xl tracking-wider text-white md:text-5xl">Saved Debates</h2>
            <p className="mt-2 text-sm text-muted-foreground">Every saved debate, with full agent arguments and source receipts. Ask a new question in the chat below.</p>
          </div>
          {turns.map((turn) => (
            <TurnBlock
              key={turn.id}
              turn={turn}
              onTranslateAgent={(which, lang) => translateAgent(turn.id, which, lang)}
              onTranslateJudge={(lang) => translateJudge(turn.id, lang)}
            />
          ))}
        </div>
      </section>

      <FounderSection />
      <VisionSection />
      <Footer />

      {/* Sticky chat composer */}
      <Composer
        composerRef={composerRef}
        prompt={prompt}
        setPrompt={setPrompt}
        busy={busy}
        onSubmit={() => run(prompt)}
        showExamples={!hasTurns}
        onExample={(ex) => run(ex)}
      />
    </div>
  );
}

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  return "Unknown error";
}

/* ───────────────────────── UI Pieces ───────────────────────── */

function SiteNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-black/70 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 md:px-10">
        <a href="#top" className="flex items-center gap-2">
          <span className="font-display text-3xl font-bold tracking-widest text-[var(--brand-accent)]">
            THENEED
          </span>
          <span className="font-display text-3xl tracking-widest text-white">.AI</span>
        </a>
        <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex">
          <a href="#arena" className="hover:text-white">
            Arena
          </a>
          <a href="#vision" className="hover:text-white">
            Why theneed.ai
          </a>
          <a href="#founder" className="hover:text-white">
            Founder
          </a>
        </nav>
        <a
          href="#arena"
          className="rounded-sm bg-brand bg-brand-hover px-4 py-2 text-sm font-semibold uppercase tracking-wider text-white"
        >
          <Play className="mr-1 inline h-3.5 w-3.5 fill-white" /> Run a debate
        </a>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section id="top" className="hero-vignette relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_30%,rgba(139,92,246,0.18),transparent_40%)]" />
      <div className="relative mx-auto max-w-5xl px-4 py-16 text-center md:py-24">
        <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium uppercase tracking-widest text-muted-foreground">
          <span className="h-2 w-2 animate-pulse-accent rounded-full bg-[var(--brand-accent)]" />
          Debatable AI · Multi-Agent Verification Engine
        </div>
        <h1 className="font-display text-5xl leading-[0.95] tracking-wider text-white md:text-7xl">
          Stop trusting one AI with <span className="text-[var(--brand-accent)]">decisions that matter.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-3xl text-base text-muted-foreground md:text-lg">
          Single LLMs hide hallucinations behind a confident tone. The Need AI gives three competing agents the
          same live search results, drops claims whose quotes are not in the cited source, and lets a separate
          Meta-Judge pick the strongest answer.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3">
          <a
            href="#episodes"
            onClick={(e) => {
              e.preventDefault();
              document.getElementById("episodes")?.scrollIntoView({ behavior: "smooth" });
            }}
            className="rounded-sm bg-brand bg-brand-hover px-6 py-3 text-sm font-semibold uppercase tracking-wider text-white"
          >
            <Play className="mr-2 inline h-4 w-4 fill-white" />
            Explore Saved Debates (Free)
          </a>
          <p className="text-xs text-muted-foreground">
            No sign-up required · Inspect full agent debates &amp; live source receipts
          </p>
        </div>
      </div>
    </section>
  );
}

function LandingHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="mb-10 text-center">
      <p className="text-xs font-bold uppercase tracking-[0.3em] text-[var(--brand-accent)]">{eyebrow}</p>
      <h2 className="mt-2 font-display text-4xl tracking-wider text-white md:text-5xl">{title}</h2>
    </div>
  );
}

function ProblemStrip() {
  const cards = [
    ["Confident Hallucinations", 'Single chatbots smooth over missing facts and blend conflicting dates into a false "live" narrative—without warning you.'],
    ["Unchecked Model Bias", "Every frontier model carries its own alignment quirks, tone bias, or ecosystem preferences that skew your answer."],
    ["Black-Box Summaries", "Standard AI tools summarize web links without showing which claims actually survived source verification."],
  ];
  return (
    <section className="border-t border-white/5 px-4 py-20 md:px-10">
      <div className="mx-auto max-w-6xl">
        <LandingHeading eyebrow="Why Single-LLM Chatbots Fail You" title="One model = one set of blind spots." />
        <div className="grid gap-4 md:grid-cols-3">
          {cards.map(([t, d]) => (
            <div key={t} className="rounded-sm border border-white/10 bg-white/[0.03] p-6">
              <h3 className="text-lg font-semibold text-white">{t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    ["01", "Shared Live Telemetry", "We inject the exact same verified web excerpts and timestamps into three distinct AI personas—The Brutal Critic, The Strategist, and The Visionary."],
    ["02", "Independent Arguments", "Each agent answers independently, flags date mismatches and weak evidence, and must quote its source word for word."],
    ["03", "The Supreme Meta-Judge Verdict", "A separate model compares the answers using the same source excerpts, picks a winner and links its points to their sources."],
  ];
  return (
    <section className="border-t border-white/5 bg-[#07060d] px-4 py-20 md:px-10">
      <div className="mx-auto max-w-6xl">
        <LandingHeading eyebrow="From Monologue to Cross-Examination" title="Three agents argue. One Meta-Judge audits. You get receipts." />
        <div className="grid gap-4 md:grid-cols-3">
          {steps.map(([n, t, d]) => (
            <div key={n} className="relative rounded-sm border border-white/10 bg-white/[0.03] p-6">
              <p className="font-display text-5xl tracking-wider text-[var(--brand-accent)]">{n}</p>
              <h3 className="mt-2 text-lg font-semibold text-white">{t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function ComparisonTable() {
  const rows = [
    ["Output Style", "Single confident monologue", "3-agent debate + Supreme Meta-Judge verdict"],
    ["Conflicting Dates", "Silently blended together", "Explicitly flagged as Chronology Failures"],
    ["Unsupported Claims", "Passed off as fact", "Penalized & stripped before final verdict"],
    ["Source Verification", "Generic link list at the bottom", "Claim-level badges tied to exact excerpts"],
    ["Your Workflow", "Copy, paste, and hope it's right", "Audit the winning argument in 10 seconds"],
  ];
  return (
    <section className="border-t border-white/5 px-4 py-20 md:px-10">
      <div className="mx-auto max-w-5xl">
        <LandingHeading eyebrow="Side by side" title="The Need AI vs. Standard Chatbots" />
        <div className="overflow-x-auto rounded-sm border border-white/10">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs uppercase tracking-wider">
                <th className="p-4 font-semibold text-muted-foreground">What You Get</th>
                <th className="p-4 font-semibold text-muted-foreground">Standard Single-LLM Chatbot</th>
                <th className="bg-[var(--brand-accent)]/10 p-4 font-semibold text-white">The Need AI (Debatable AI)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([a, b, c]) => (
                <tr key={a} className="border-b border-white/5 last:border-0">
                  <td className="p-4 font-medium text-white">{a}</td>
                  <td className="p-4 text-muted-foreground">{b}</td>
                  <td className="bg-[var(--brand-accent)]/10 p-4 text-white">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function TurnBlock({
  turn,
  onTranslateAgent,
  onTranslateJudge,
}: {
  turn: Turn;
  onTranslateAgent: (
    which: "critic" | "strategist" | "visionary",
    lang: (typeof LANGS)[number] | null,
  ) => void;
  onTranslateJudge: (lang: (typeof LANGS)[number] | null) => void;
}) {
  return (
    <div id={`turn-${turn.id}`} className="space-y-6 scroll-mt-24">
      {/* User prompt bubble */}
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-[var(--brand-accent)]/40 bg-[var(--brand-accent)]/10 px-5 py-3 text-white shadow-lg md:max-w-[70%]">
          <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--brand-accent)]">
            {turn.episodeNumber ? `Episode ${String(turn.episodeNumber).padStart(2, "0")}` : "New Episode"} · Your Prompt
          </p>
          <p className="mt-1 text-base leading-snug">{turn.prompt}</p>
        </div>
      </div>

      {turn.cached && (
        <p className="rounded-sm border border-white/10 bg-white/[0.03] px-4 py-2 text-xs text-muted-foreground">
          Saved replay · matched this question without new search or AI calls.
        </p>
      )}
      <TelemetryBar phase={turn.phase} factSheet={turn.factSheet} />
      {turn.persistenceError && (
        <p className="rounded-sm border border-[var(--brand-accent)]/40 bg-[var(--brand-accent)]/10 px-4 py-2 text-xs text-muted-foreground">
          {turn.persistenceError}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <AgentCard
          role="critic"
          title="The Brutal Critic"
          modelLabel={turn.cached ? "Archived answer" : AGENT_MODELS.critic.label}
          tagline="Deep reasoning · dismantles assumptions with live data"
          state={turn.critic}
          onTranslate={(l) => onTranslateAgent("critic", l)}
        />
        <AgentCard
          role="strategist"
          title="The Lightweight Strategist"
          modelLabel={turn.cached ? "Archived answer" : AGENT_MODELS.strategist.label}
          tagline="Pragmatic, data-backed roadmaps and predictions"
          state={turn.strategist}
          onTranslate={(l) => onTranslateAgent("strategist", l)}
        />
        <AgentCard
          role="visionary"
          title="The Contrarian Visionary"
          modelLabel={turn.cached ? "Archived answer" : AGENT_MODELS.visionary.label}
          tagline="Second-order effects and underdog scenarios"
          state={turn.visionary}
          onTranslate={(l) => onTranslateAgent("visionary", l)}
        />
      </div>

      {/* Inline Meta-Judge verdict — appears in the conversation flow */}
      {turn.judge.status !== "idle" && (
        <JudgeBlock judge={turn.judge} onTranslate={onTranslateJudge} />
      )}

      {turn.supportNote && <p className="text-xs text-muted-foreground">{turn.supportNote}</p>}
      {turn.receipt && (
        <p className="rounded-sm border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-muted-foreground">
          <span className="font-semibold text-white">Cost receipt:</span> {turn.receipt.calls} Claude calls ·{" "}
          {turn.receipt.inputTokens.toLocaleString("en-IE")} tokens in ·{" "}
          {turn.receipt.outputTokens.toLocaleString("en-IE")} tokens out · about ${turn.receipt.costUsd.toFixed(4)}.
          Successful calls only; search and translation are not included.
        </p>
      )}
    </div>
  );
}

function JudgeBlock({
  judge,
  onTranslate,
}: {
  judge: JudgeState;
  onTranslate: (lang: (typeof LANGS)[number] | null) => void;
}) {
  return (
    <div className="overflow-hidden rounded-sm border-2 border-[var(--brand-accent)]/60 bg-gradient-to-br from-[#160c2e] to-[#07060d] shadow-[0_0_40px_rgba(139,92,246,0.15)]">
      <div className="flex items-center gap-3 border-b border-white/5 bg-black/40 px-5 py-3">
        <Crown className="h-6 w-6 text-[var(--judge)]" />
        <h3 className="font-display text-xl tracking-wider text-white md:text-2xl">
          SUPREME META-JUDGE
        </h3>
        <span className="ml-2 rounded-full bg-[var(--brand-accent)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-white">
          Verdict
        </span>
      </div>
      <div className="px-5 py-5 md:px-8 md:py-6">
        {judge.status === "running" && (
          <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--brand-accent)]" />
            <p className="font-display text-lg tracking-wider">
              The Judge is deliberating…
            </p>
            <div className="shimmer-bar h-1 w-56 rounded-full bg-white/5" />
          </div>
        )}
        {judge.status === "error" && (
          <div className="rounded-md border border-[var(--brand-accent)]/40 bg-[var(--brand-accent)]/10 p-4 text-sm">
            <p className="font-semibold text-[var(--brand-accent)]">
              Meta-Judge signal lost
            </p>
            <p className="mt-1 text-muted-foreground">{judge.error}</p>
          </div>
        )}
        {judge.status === "ok" && (
          <>
            {judge.translateError && (
              <p role="alert" className="mb-2 text-xs text-[var(--brand-accent)]">{judge.translateError}</p>
            )}
            {judge.translating && (
              <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Translating verdict…
              </div>
            )}
            {judge.translatedTo && !judge.translating && (
              <p className="mb-2 text-[10px] uppercase tracking-widest text-[var(--brand-accent)]">
                Showing verdict in: {judge.translatedTo}
              </p>
            )}
            <article className="prose prose-invert max-w-none prose-headings:font-display prose-headings:tracking-wider prose-h3:text-[var(--judge)] prose-table:text-sm prose-th:bg-white/5">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{judge.text}</ReactMarkdown>
            </article>
            <div className="mt-6 flex flex-wrap items-center gap-1.5 border-t border-white/5 pt-4">
              <span className="mr-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                Translate verdict:
              </span>
              {LANGS.map((l) => (
                <button
                  key={l.key}
                  disabled={judge.translating}
                  onClick={() => onTranslate(l)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    judge.translatedTo === l.label
                      ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/15 text-white"
                      : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/30 hover:text-white"
                  } disabled:opacity-50`}
                >
                  <span className="mr-1">{l.flag}</span>
                  {l.label}
                </button>
              ))}
              <button
                disabled={judge.translating || !judge.translatedTo}
                onClick={() => onTranslate(null)}
                className="ml-auto inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-white/30 hover:text-white disabled:opacity-40"
              >
                <RotateCcw className="h-3 w-3" />
                Original
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Composer({
  composerRef,
  prompt,
  setPrompt,
  busy,
  onSubmit,
  showExamples,
  onExample,
}: {
  composerRef: React.RefObject<HTMLInputElement | null>;
  prompt: string;
  setPrompt: (s: string) => void;
  busy: boolean;
  onSubmit: () => void;
  showExamples: boolean;
  onExample: (s: string) => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-gradient-to-t from-black via-black/95 to-black/70 backdrop-blur-xl">
      <div className="mx-auto max-w-5xl px-4 py-4 md:px-10">
        {showExamples && (
          <div className="mb-3 flex flex-wrap justify-center gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                disabled={busy}
                onClick={() => onExample(ex)}
                className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-muted-foreground transition hover:border-[var(--brand-accent)] hover:bg-[var(--brand-accent)]/10 hover:text-white disabled:opacity-50"
              >
                {ex}
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          className="flex items-center gap-2"
        >
          <input
            ref={composerRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={busy}
            placeholder={
              busy
                ? "Agents are debating… you can queue your next thought."
                : "Ask anything — we'll ground it in live telemetry."
            }
            className="h-12 flex-1 rounded-sm border border-white/15 bg-black/70 px-4 text-sm text-white placeholder:text-muted-foreground focus:border-[var(--brand-accent)] focus:outline-none focus:ring-2 ring-brand md:h-14 md:text-base md:px-5"
          />
          <button
            type="submit"
            disabled={busy || !prompt.trim()}
            className="bg-brand bg-brand-hover inline-flex h-12 items-center justify-center gap-2 rounded-sm px-4 text-sm font-bold uppercase tracking-wider text-white transition disabled:opacity-50 md:h-14 md:px-6 md:text-base"
          >
            {busy ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Send className="h-5 w-5" />
            )}
            <span className="hidden sm:inline">{busy ? "Streaming" : "Send"}</span>
          </button>
        </form>
        <p className="mt-2 text-center text-[10px] uppercase tracking-widest text-muted-foreground">
          Live telemetry · 3 grounded agents · 1 Meta-Judge · claims checked against sources
        </p>
      </div>
    </div>
  );
}

function SectionHeading({
  kicker,
  title,
  sub,
}: {
  kicker: string;
  title: string;
  sub?: string;
}) {
  return (
    <div className="mb-6">
      <p className="text-xs font-bold uppercase tracking-[0.3em] text-[var(--brand-accent)]">
        {kicker}
      </p>
      <h2 className="mt-2 font-display text-4xl tracking-wider text-white md:text-5xl">
        {title}
      </h2>
      {sub && <p className="mt-2 text-muted-foreground">{sub}</p>}
    </div>
  );
}

function TelemetryBar({
  phase,
  factSheet,
}: {
  phase: string;
  factSheet: { source_name: string; url: string }[];
}) {
  const telemetry = factSheet.length
    ? { sourceCount: factSheet.length, sources: factSheet.map((s) => ({ title: s.source_name, url: s.url })) }
    : null;
  const grounding = phase === "grounding";
  return (
    <div className="rounded-sm border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Radar
            className={`h-5 w-5 text-[var(--brand-accent)] ${grounding ? "animate-spin" : ""}`}
          />
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              [REAL-TIME GROUNDED TELEMETRY CONTEXT]
            </p>
            <p className="text-sm text-white">
              {grounding
                ? "Fetching live web telemetry via Tavily…"
                : telemetry
                  ? `${telemetry.sourceCount} verified live sources injected into all three agents`
                  : "Awaiting your prompt — telemetry will spin up on submit."}
            </p>
          </div>
        </div>
        {telemetry && telemetry.sources.length > 0 && (
          <div className="hidden flex-wrap justify-end gap-1.5 md:flex max-w-[55%]">
            {telemetry.sources.slice(0, 5).map((s, i) => (
              <a
                key={i}
                href={s.url}
                target="_blank"
                rel="noreferrer"
                title={s.title}
                className="truncate max-w-[140px] rounded-full border border-white/10 bg-black/40 px-2.5 py-0.5 text-[11px] text-muted-foreground hover:border-[var(--brand-accent)] hover:text-white"
              >
                [{i + 1}] {new URL(s.url).hostname.replace(/^www\./, "")}
              </a>
            ))}
          </div>
        )}
      </div>
      {grounding && <div className="shimmer-bar mt-3 h-1 rounded-full bg-white/5" />}
    </div>
  );
}

function AgentCard({
  role,
  title,
  modelLabel,
  tagline,
  state,
  onTranslate,
}: {
  role: "critic" | "strategist" | "visionary";
  title: string;
  modelLabel: string;
  tagline: string;
  state: AgentState;
  onTranslate: (lang: (typeof LANGS)[number] | null) => void;
}) {
  const accent =
    role === "critic"
      ? "var(--critic)"
      : role === "strategist"
        ? "var(--strategist)"
        : "var(--visionary)";
  const glow =
    role === "critic"
      ? "glow-critic"
      : role === "strategist"
        ? "glow-strategist"
        : "glow-visionary";
  const Icon = role === "critic" ? Swords : role === "strategist" ? Brain : Sparkles;

  return (
    <div
      className={`${glow} relative flex flex-col overflow-hidden rounded-sm border border-white/10 bg-[#12101c] transition`}
    >
      {/* Header */}
      <div
        className="flex items-center gap-3 border-b border-white/5 px-5 py-4"
        style={{
          background: `linear-gradient(90deg, color-mix(in oklch, ${accent} 18%, transparent), transparent)`,
        }}
      >
        <div
          className="flex h-10 w-10 items-center justify-center rounded-sm"
          style={{ background: `color-mix(in oklch, ${accent} 25%, black)` }}
        >
          <Icon className="h-5 w-5" style={{ color: accent }} />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-display text-xl tracking-wider text-white">{title}</h3>
          <p className="truncate text-xs text-muted-foreground">{tagline}</p>
        </div>
        <div className="text-right">
          <code className="rounded bg-black/60 px-2 py-1 text-[10px] text-muted-foreground">
            {modelLabel}
          </code>
          <p className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">
            {modelLabel === "Archived answer" ? "Saved replay" : "Claude API"}
          </p>
        </div>
      </div>

      {/* Body */}
      <div className="min-h-[300px] flex-1 px-5 py-4">
        {state.status === "idle" && (
          <p className="flex h-full items-center justify-center text-sm text-muted-foreground">
            Idle — submit a prompt to deploy this agent.
          </p>
        )}
        {state.status === "running" && <RunningState accent={accent} />}
        {state.status === "error" && <FailureState message={state.error ?? ""} />}
        {state.status === "ok" && (
          <>
            {state.translateError && (
              <p role="alert" className="mb-2 text-xs text-[var(--brand-accent)]">{state.translateError}</p>
            )}
            {state.translating && (
              <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Translating…
              </div>
            )}
            {state.translatedTo && !state.translating && (
              <p className="mb-2 text-[10px] uppercase tracking-widest text-[var(--brand-accent)]">
                Showing: {state.translatedTo}
              </p>
            )}
            <article className="prose prose-invert max-w-none prose-sm prose-headings:font-display prose-headings:tracking-wider prose-p:text-foreground prose-strong:text-white prose-li:marker:text-[var(--brand-accent)]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{state.text}</ReactMarkdown>
            </article>
          </>
        )}
      </div>

      {/* Language toggles */}
      {state.status === "ok" && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-white/5 bg-black/40 px-5 py-3">
          {LANGS.map((l) => (
            <button
              key={l.key}
              disabled={state.translating}
              onClick={() => onTranslate(l)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                state.translatedTo === l.label
                  ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/15 text-white"
                  : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/30 hover:text-white"
              } disabled:opacity-50`}
            >
              <span className="mr-1">{l.flag}</span>
              {l.label}
            </button>
          ))}
          <button
            disabled={state.translating || !state.translatedTo}
            onClick={() => onTranslate(null)}
            className="ml-auto inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-white/30 hover:text-white disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            Original
          </button>
        </div>
      )}
    </div>
  );
}

function RunningState({ accent }: { accent: string }) {
  return (
    <div className="space-y-3 py-2">
      <div className="flex items-center gap-2 text-sm" style={{ color: accent }}>
        <Loader2 className="h-4 w-4 animate-spin" />
        <span className="font-medium">Agent thinking on live telemetry…</span>
      </div>
      <div className="space-y-2">
        <div className="h-3 w-5/6 animate-pulse rounded bg-white/5" />
        <div className="h-3 w-4/6 animate-pulse rounded bg-white/5" />
        <div className="h-3 w-3/4 animate-pulse rounded bg-white/5" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-white/5" />
      </div>
    </div>
  );
}

function FailureState({ message }: { message: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 rounded-sm border border-dashed border-[var(--brand-accent)]/30 bg-[var(--brand-accent)]/5 p-6 text-center">
      <AlertTriangle className="h-7 w-7 text-[var(--brand-accent)]" />
      <div>
        <p className="font-display text-lg tracking-wider text-white">
          Agent unavailable
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Only agents that complete validated answers can reach the Meta-Judge.
        </p>
        {message && (
          <p role="alert" className="mt-3 max-w-full text-sm leading-relaxed text-muted-foreground">
            {message}
          </p>
        )}
      </div>
    </div>
  );
}

function FounderSection() {
  return (
    <section id="founder" className="relative border-t border-white/5 bg-[#07060d] px-4 py-20 md:px-10">
      <div className="mx-auto grid max-w-6xl items-center gap-12 md:grid-cols-[auto_1fr]">
        <div className="relative mx-auto">
          <div className="absolute -inset-3 rounded-full bg-gradient-to-tr from-[var(--brand-accent)] via-transparent to-transparent opacity-60 blur-2xl" />
          <img
            src="https://github.com/Dakshu13.png?size=600"
            onError={(event) => {
              event.currentTarget.onerror = null;
              event.currentTarget.src = "/avatar.jpg";
            }}
            alt="Dakshina Moorthy Ramesh"
            width={280}
            height={280}
            className="relative h-64 w-64 rounded-full border-4 border-[var(--brand-accent)] object-cover shadow-2xl md:h-72 md:w-72"
          />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.3em] text-[var(--brand-accent)]">
            About the Builder
          </p>
          <h2 className="mt-2 font-display text-4xl tracking-wider text-white md:text-5xl">
            Dakshina Moorthy Ramesh
          </h2>
          <p className="mt-2 text-sm font-medium text-white/80">
            Analyst - Data Processing and Data Digitization at IMSCAN (Ireland) Limited | MSc AI &amp; NLP (DCU) | Stamp 1G
          </p>
          <h3 className="mt-6 font-display text-2xl tracking-wider text-white">Why I built this</h3>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            At work I check healthcare data for duplicate rows and missing values before anyone relies on it. In my
            MSc dissertation at DCU, a joint project on summarising Tamil and Malayalam product reviews, the pipeline
            that automatic scores ranked low was the one human annotators rated best. Both taught me the same thing:
            something that looks right still needs checking. AI answers sound confident whether or not they are right,
            so I built theneed.ai to show the working: where each claim came from, whether the quote supports it, and
            what the answer cost.
          </p>
          <h3 className="mt-6 font-display text-2xl tracking-wider text-white">What makes it different</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed text-muted-foreground">
            <li>A claim is dropped if its quote is not in the cited source.</li>
            <li>A second check labels whether the quote actually supports the claim.</li>
            <li>Each new debate shows the tokens it used and what it cost.</li>
            <li>It states its limits: the checker and the judge are AI models, and they can be wrong.</li>
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">Built with Lovable and AI coding tools.</p>
          <a
            href="https://www.linkedin.com/in/dakshina-moorthy-ramesh-22651221a"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 inline-flex items-center gap-2 rounded-sm border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white hover:border-[var(--brand-accent)]"
          >
            Connect on LinkedIn ↗
          </a>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {[
              ["30%", "fewer cross-system data errors in hospital data at IMSCAN"],
              ["7,340", "reviews tested across 4 AI summarisation pipelines (MSc dissertation)"],
              ["1.6M+", "flight & weather records modelled to predict delays"],
            ].map(([n, l]) => (
              <div key={n} className="rounded-sm border border-white/10 bg-white/[0.03] p-4">
                <p className="font-display text-3xl tracking-wider text-[var(--brand-accent)]">{n}</p>
                <p className="mt-1 text-xs leading-snug text-muted-foreground">{l}</p>
              </div>
            ))}
          </div>
          <ul className="mt-6 space-y-3 text-sm leading-relaxed text-muted-foreground">
            <li><span className="text-white">IMSCAN · Dublin (Oct 2025 – now)</span> — validates healthcare data for St. Vincent's and Beaumont hospitals under 48-hour deadlines, builds Power BI dashboards for management, and wrote the GDPR documentation the team now uses as its standard.</li>
            <li><span className="text-white">KRISS.AI · AI Growth Fellow (2025)</span> — built SQL tables to track performance across healthcare and dental client workflows.</li>
            <li><span className="text-white">Hexnode · Chennai (2023–24)</span> — resolved 250+ queries for 1,000+ enterprise users at 95% satisfaction; automation cut device setup time by 82%.</li>
            <li><span className="text-white">Dissertation</span> — a joint project supervised by Prof. Anya Belz &amp; Dr. Mohammad Saad at DCU, judging AI summaries with ROUGE, BERTScore and human review.</li>
          </ul>
          <div className="mt-6 flex flex-wrap gap-2">
            {[
              "AI · NLP",
              "Python · SQL",
              "Power BI",
              "GDPR",
              "Azure AZ-900",
              "Dublin City University",
              "Stamp 1G · available now",
              "Lucan CC 🏏",
            ].map((t) => (
              <span
                key={t}
                className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-muted-foreground"
              >
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function VisionSection() {
  return (
    <section id="vision" className="relative border-t border-white/5 hero-vignette px-4 py-20 md:px-10">
      <div className="mx-auto max-w-5xl">
        <SectionHeading
          kicker="ORIGIN STORY"
          title="Why I built theneed.ai"
          sub="A founder's note from inside the hallucination problem."
        />
        <div className="grid gap-8 md:grid-cols-2">
          <div className="rounded-sm border border-white/10 bg-white/[0.03] p-6">
            <h3 className="font-display text-2xl tracking-wider text-[var(--brand-accent)]">
              The Problem
            </h3>
            <p className="mt-3 text-muted-foreground leading-relaxed">
              Ask a chatbot about something recent and it can name a manager who has
              already been sacked, or quote a number that was never published, in
              the same confident tone. The cause: <span className="text-white">static
              parameters pretending to be reality.</span>
            </p>
          </div>
          <div className="rounded-sm border border-white/10 bg-white/[0.03] p-6">
            <h3 className="font-display text-2xl tracking-wider text-[var(--brand-accent)]">
              The Belief
            </h3>
            <p className="mt-3 text-muted-foreground leading-relaxed">
              One model alone will always drift. <span className="text-white">Three
              personas asked to cite the same live sources, with a separate
              call sitting in judgment</span> — a better starting point than
              one confident answer, though you should still check the sources.
            </p>
          </div>
        </div>
        <div className="mt-8 rounded-sm border-l-4 border-[var(--brand-accent)] bg-white/[0.04] p-6">
          <p className="font-display text-2xl tracking-wide text-white md:text-3xl">
            “theneed.ai isn't a chatbot. It's a courtroom where AI agents are asked to
            <span className="text-[var(--brand-accent)]"> show </span>
            where their claims come from.”
          </p>
          <p className="mt-3 text-sm uppercase tracking-widest text-muted-foreground">
            — Dakshina, Founder
          </p>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-white/5 bg-black px-4 py-10 text-center text-xs text-muted-foreground">
      <p>
        <Sparkles className="mr-1 inline h-3 w-3 text-[var(--brand-accent)]" />
        theneed.ai — adversarial AI arena · powered by Claude + Tavily live search · © 2026
      </p>
    </footer>
  );
}
