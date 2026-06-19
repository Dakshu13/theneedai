import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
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
  Eye,
  X,
} from "lucide-react";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import {
  groundQuery,
  runAgent,
  metaJudge,
  translateText,
} from "@/lib/arena.functions";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "theneed.ai — Adversarial Arena" },
      {
        name: "description",
        content:
          "A 2-model adversarial arena powered by Groq and live web telemetry. Watch llama-3.3-70b and llama-3.1-8b debate grounded facts in real-time, then a Meta-Judge declares the winner.",
      },
      { property: "og:title", content: "theneed.ai — Adversarial AI Arena" },
      {
        property: "og:description",
        content:
          "Two Groq agents debate. One Meta-Judge decides. Zero hallucinations, fully grounded in live search.",
      },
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
  original?: string;
};

type JudgeState = {
  status: "idle" | "running" | "ok" | "error";
  text: string;
  original: string;
  error?: string;
  translatedTo?: string | null;
  translating?: boolean;
};

type Turn = {
  id: string;
  prompt: string;
  phase: "grounding" | "agents" | "judge" | "done";
  telemetry: {
    text: string;
    sources: { title: string; url: string }[];
    sourceCount: number;
  } | null;
  critic: AgentState;
  strategist: AgentState;
  judge: JudgeState;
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

function Arena() {
  const ground = useServerFn(groundQuery);
  const agent = useServerFn(runAgent);
  const judge = useServerFn(metaJudge);
  const translate = useServerFn(translateText);

  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<"idle" | "grounding" | "agents" | "judge" | "done">(
    "idle",
  );
  const [telemetry, setTelemetry] = useState<{
    text: string;
    sources: { title: string; url: string }[];
    sourceCount: number;
  } | null>(null);

  const [critic, setCritic] = useState<AgentState>({ status: "idle", text: "" });
  const [strategist, setStrategist] = useState<AgentState>({ status: "idle", text: "" });

  const [judgeText, setJudgeText] = useState("");
  const [judgeStatus, setJudgeStatus] = useState<"idle" | "running" | "ok" | "error">(
    "idle",
  );
  const [judgeError, setJudgeError] = useState<string | null>(null);
  const [judgeOriginal, setJudgeOriginal] = useState("");
  const [judgeTranslatedTo, setJudgeTranslatedTo] = useState<string | null>(null);
  const [judgeTranslating, setJudgeTranslating] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const arenaRef = useRef<HTMLDivElement>(null);

  const run = useCallback(
    async (q: string) => {
      if (!q.trim() || busy) return;
      setBusy(true);
      setPhase("grounding");
      setTelemetry(null);
      setCritic({ status: "running", text: "" });
      setStrategist({ status: "running", text: "" });
      setJudgeText("");
      setJudgeStatus("idle");
      setJudgeError(null);
      setJudgeOriginal("");
      setJudgeTranslatedTo(null);
      setJudgeTranslating(false);
      setDrawerOpen(false);

      requestAnimationFrame(() => {
        arenaRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });

      let tele: Awaited<ReturnType<typeof ground>>;
      try {
        tele = await ground({ data: { prompt: q } });
        setTelemetry({
          text: tele.telemetry,
          sources: tele.sources,
          sourceCount: tele.sourceCount,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Grounding failed";
        setCritic({ status: "error", text: "", error: msg });
        setStrategist({ status: "error", text: "", error: msg });
        setBusy(false);
        setPhase("idle");
        return;
      }

      setPhase("agents");

      const [criticRes, stratRes] = await Promise.allSettled([
        agent({ data: { agent: "critic", prompt: q, telemetry: tele.telemetry } }),
        agent({ data: { agent: "strategist", prompt: q, telemetry: tele.telemetry } }),
      ]);

      const criticText =
        criticRes.status === "fulfilled" ? criticRes.value.text : null;
      const stratText =
        stratRes.status === "fulfilled" ? stratRes.value.text : null;

      setCritic(
        criticRes.status === "fulfilled"
          ? { status: "ok", text: criticRes.value.text, original: criticRes.value.text }
          : {
              status: "error",
              text: "",
              error: errMsg(criticRes.reason),
            },
      );
      setStrategist(
        stratRes.status === "fulfilled"
          ? { status: "ok", text: stratRes.value.text, original: stratRes.value.text }
          : {
              status: "error",
              text: "",
              error: errMsg(stratRes.reason),
            },
      );

      // Meta-judge — fire if at least one agent succeeded
      if (!criticText && !stratText) {
        setBusy(false);
        setPhase("done");
        return;
      }

      setPhase("judge");
      setJudgeStatus("running");
      setDrawerOpen(true); // open the drawer the moment judge starts

      try {
        const j = await judge({
          data: {
            prompt: q,
            telemetry: tele.telemetry,
            critic: criticText,
            strategist: stratText,
          },
        });
        setJudgeText(j.text);
        setJudgeOriginal(j.text);
        setJudgeStatus("ok");
      } catch (e) {
        setJudgeError(errMsg(e));
        setJudgeStatus("error");
      }
      setBusy(false);
      setPhase("done");
    },
    [agent, busy, ground, judge],
  );

  const handleTranslate = async (
    which: "critic" | "strategist",
    lang: (typeof LANGS)[number] | null,
  ) => {
    const target = which === "critic" ? critic : strategist;
    const setter = which === "critic" ? setCritic : setStrategist;
    if (target.status !== "ok") return;

    if (!lang) {
      // restore
      setter({ ...target, text: target.original ?? target.text, translatedTo: null });
      return;
    }
    setter({ ...target, translating: true });
    try {
      const { text } = await translate({
        data: { text: target.original ?? target.text, language: lang.key },
      });
      setter({
        ...target,
        text,
        translatedTo: lang.label,
        translating: false,
      });
    } catch (e) {
      setter({ ...target, translating: false });
      console.error(e);
    }
  };

  const handleJudgeTranslate = async (lang: (typeof LANGS)[number] | null) => {
    if (judgeStatus !== "ok") return;
    if (!lang) {
      setJudgeText(judgeOriginal);
      setJudgeTranslatedTo(null);
      return;
    }
    setJudgeTranslating(true);
    try {
      const { text } = await translate({
        data: { text: judgeOriginal, language: lang.key },
      });
      setJudgeText(text);
      setJudgeTranslatedTo(lang.label);
    } catch (e) {
      console.error(e);
    } finally {
      setJudgeTranslating(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <NetflixNav />
      <Hero
        onSubmit={run}
        prompt={prompt}
        setPrompt={setPrompt}
        busy={busy}
      />

      {/* Arena */}
      <section ref={arenaRef} className="relative px-4 py-16 md:px-10">
        <div className="mx-auto max-w-7xl">
          <SectionHeading
            kicker="LIVE EPISODE"
            title="The Arena"
            sub="Two Groq models. One brutal truth. Grounded in real-time web telemetry."
          />

          <TelemetryBar phase={phase} telemetry={telemetry} />

          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <AgentCard
              role="critic"
              title="The Brutal Critic"
              modelLabel="llama-3.3-70b-versatile"
              tagline="70B · dismantles assumptions with live data"
              state={critic}
              onTranslate={(l) => handleTranslate("critic", l)}
            />
            <AgentCard
              role="strategist"
              title="The Lightweight Strategist"
              modelLabel="llama-3.1-8b-instant"
              tagline="8B · fast, pragmatic, data-backed roadmaps"
              state={strategist}
              onTranslate={(l) => handleTranslate("strategist", l)}
            />
          </div>

          {phase === "done" && judgeStatus === "ok" && (
            <div className="mt-6 flex justify-center">
              <Button
                onClick={() => setDrawerOpen(true)}
                className="bg-netflix bg-netflix-hover h-11 px-6 font-semibold"
              >
                <Eye className="mr-2 h-4 w-4" />
                Re-open Meta-Judge verdict
              </Button>
            </div>
          )}
        </div>
      </section>

      <FounderSection />
      <VisionSection />
      <Footer />

      {/* Meta-Judge drawer — auto-opens the millisecond judge starts */}
      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent className="border-t-2 border-[var(--netflix-red)] bg-[#0a0a0a] text-foreground">
          <DrawerHeader className="border-b border-white/5">
            <DrawerTitle className="flex items-center gap-3 font-display text-3xl tracking-wider">
              <Crown className="h-7 w-7 text-[var(--judge)]" />
              SUPREME META-JUDGE
              <span className="ml-2 rounded-full bg-[var(--netflix-red)] px-2 py-0.5 text-xs font-bold uppercase tracking-widest text-white">
                Verdict
              </span>
            </DrawerTitle>
            <DrawerDescription className="text-muted-foreground">
              llama-3.3-70b-versatile arbitrating both agents against the live telemetry.
            </DrawerDescription>
          </DrawerHeader>
          <div className="mx-auto w-full max-w-4xl overflow-y-auto px-6 pb-12 pt-4">
            {judgeStatus === "running" && (
              <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-[var(--netflix-red)]" />
                <p className="font-display text-xl tracking-wider">
                  The Judge is deliberating…
                </p>
                <div className="shimmer-bar h-1 w-64 rounded-full bg-white/5" />
              </div>
            )}
            {judgeStatus === "error" && (
              <div className="rounded-md border border-[var(--netflix-red)]/40 bg-[var(--netflix-red)]/10 p-4 text-sm">
                <p className="font-semibold text-[var(--netflix-red)]">
                  Meta-Judge signal lost
                </p>
                <p className="mt-1 text-muted-foreground">{judgeError}</p>
              </div>
            )}
            {judgeStatus === "ok" && (
              <>
                {judgeTranslating && (
                  <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Translating verdict…
                  </div>
                )}
                {judgeTranslatedTo && !judgeTranslating && (
                  <p className="mb-2 text-[10px] uppercase tracking-widest text-[var(--netflix-red)]">
                    Showing verdict in: {judgeTranslatedTo}
                  </p>
                )}
                <article className="prose prose-invert max-w-none prose-headings:font-display prose-headings:tracking-wider prose-h3:text-[var(--judge)] prose-table:text-sm prose-th:bg-white/5">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {judgeText}
                  </ReactMarkdown>
                </article>
                <div className="mt-6 flex flex-wrap items-center gap-1.5 border-t border-white/5 pt-4">
                  <span className="mr-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                    Translate verdict:
                  </span>
                  {LANGS.map((l) => (
                    <button
                      key={l.key}
                      disabled={judgeTranslating}
                      onClick={() => handleJudgeTranslate(l)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        judgeTranslatedTo === l.label
                          ? "border-[var(--netflix-red)] bg-[var(--netflix-red)]/15 text-white"
                          : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/30 hover:text-white"
                      } disabled:opacity-50`}
                    >
                      <span className="mr-1">{l.flag}</span>
                      {l.label}
                    </button>
                  ))}
                  <button
                    disabled={judgeTranslating || !judgeTranslatedTo}
                    onClick={() => handleJudgeTranslate(null)}
                    className="ml-auto inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-white/30 hover:text-white disabled:opacity-40"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Original
                  </button>
                </div>
              </>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );

  function _unused() {
    return EXAMPLES; // keep referenced
  }
}

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  return "Unknown error";
}

/* ───────────────────────── UI Pieces ───────────────────────── */

function NetflixNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-black/70 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 md:px-10">
        <a href="#top" className="flex items-center gap-2">
          <span className="font-display text-3xl font-bold tracking-widest text-[var(--netflix-red)]">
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
          className="rounded-sm bg-netflix bg-netflix-hover px-4 py-2 text-sm font-semibold uppercase tracking-wider text-white"
        >
          <Play className="mr-1 inline h-3.5 w-3.5 fill-white" /> Run a debate
        </a>
      </div>
    </header>
  );
}

function Hero({
  onSubmit,
  prompt,
  setPrompt,
  busy,
}: {
  onSubmit: (q: string) => void;
  prompt: string;
  setPrompt: (s: string) => void;
  busy: boolean;
}) {
  return (
    <section id="top" className="hero-vignette relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_30%,rgba(229,9,20,0.18),transparent_40%)]" />
      <div className="relative mx-auto max-w-5xl px-4 py-20 md:py-28 text-center">
        <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium tracking-widest text-muted-foreground uppercase">
          <span className="h-2 w-2 animate-pulse-red rounded-full bg-[var(--netflix-red)]" />
          Now Streaming · Live AI Arena · Season 2026
        </div>
        <h1 className="font-display text-5xl leading-[0.95] tracking-wider text-white md:text-7xl lg:text-8xl">
          TWO MODELS.
          <br />
          <span className="text-[var(--netflix-red)]">ONE BRUTAL TRUTH.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-base text-muted-foreground md:text-lg">
          Ask anything. We ground it in live web telemetry, pit{" "}
          <span className="text-white">llama-3.3-70b</span> against{" "}
          <span className="text-white">llama-3.1-8b</span> on Groq, then a Meta-Judge
          declares the winner. <span className="text-[var(--netflix-red)]">Zero hallucinations. No diplomatic ties.</span>
        </p>

        <form
          id="arena"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(prompt);
          }}
          className="mx-auto mt-10 flex max-w-3xl flex-col gap-3 sm:flex-row"
        >
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={busy}
            placeholder="e.g. Who actually wins the 2026 FIFA World Cup?"
            className="h-14 flex-1 rounded-sm border border-white/15 bg-black/60 px-5 text-base text-white placeholder:text-muted-foreground focus:border-[var(--netflix-red)] focus:outline-none focus:ring-2 ring-netflix"
          />
          <button
            type="submit"
            disabled={busy || !prompt.trim()}
            className="bg-netflix bg-netflix-hover inline-flex h-14 items-center justify-center gap-2 rounded-sm px-7 text-base font-bold uppercase tracking-wider text-white transition disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Swords className="h-5 w-5" />
            )}
            {busy ? "Streaming…" : "Start Duel"}
          </button>
        </form>

        <div className="mx-auto mt-5 flex max-w-3xl flex-wrap justify-center gap-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              disabled={busy}
              onClick={() => {
                setPrompt(ex);
                onSubmit(ex);
              }}
              className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-muted-foreground transition hover:border-[var(--netflix-red)] hover:bg-[var(--netflix-red)]/10 hover:text-white disabled:opacity-50"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>
    </section>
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
      <p className="text-xs font-bold uppercase tracking-[0.3em] text-[var(--netflix-red)]">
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
  telemetry,
}: {
  phase: string;
  telemetry: { sources: { title: string; url: string }[]; sourceCount: number } | null;
}) {
  const grounding = phase === "grounding";
  return (
    <div className="rounded-sm border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Radar
            className={`h-5 w-5 text-[var(--netflix-red)] ${grounding ? "animate-spin" : ""}`}
          />
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              [REAL-TIME GROUNDED TELEMETRY CONTEXT]
            </p>
            <p className="text-sm text-white">
              {grounding
                ? "Fetching live web telemetry via Tavily…"
                : telemetry
                  ? `${telemetry.sourceCount} verified live sources injected into both agents`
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
                className="truncate max-w-[140px] rounded-full border border-white/10 bg-black/40 px-2.5 py-0.5 text-[11px] text-muted-foreground hover:border-[var(--netflix-red)] hover:text-white"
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
  role: "critic" | "strategist";
  title: string;
  modelLabel: string;
  tagline: string;
  state: AgentState;
  onTranslate: (lang: (typeof LANGS)[number] | null) => void;
}) {
  const isCritic = role === "critic";
  const accent = isCritic ? "var(--critic)" : "var(--strategist)";
  const glow = isCritic ? "glow-critic" : "glow-strategist";
  const Icon = isCritic ? Swords : Brain;

  return (
    <div
      className={`${glow} relative flex flex-col overflow-hidden rounded-sm border border-white/10 bg-[#141414] transition`}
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
            via Groq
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
            {state.translating && (
              <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Translating…
              </div>
            )}
            {state.translatedTo && !state.translating && (
              <p className="mb-2 text-[10px] uppercase tracking-widest text-[var(--netflix-red)]">
                Showing: {state.translatedTo}
              </p>
            )}
            <article className="prose prose-invert max-w-none prose-sm prose-headings:font-display prose-headings:tracking-wider prose-p:text-foreground prose-strong:text-white prose-li:marker:text-[var(--netflix-red)]">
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
                  ? "border-[var(--netflix-red)] bg-[var(--netflix-red)]/15 text-white"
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
    <div className="flex h-full flex-col items-center justify-center gap-3 rounded-sm border border-dashed border-[var(--netflix-red)]/30 bg-[var(--netflix-red)]/5 p-6 text-center">
      <AlertTriangle className="h-7 w-7 text-[var(--netflix-red)]" />
      <div>
        <p className="font-display text-lg tracking-wider text-white">
          ⚡ Re-tuning Agent Signal…
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          This agent's stream failed (rate limit, token boundary, or API error).
          The surviving agent will still reach the Meta-Judge.
        </p>
        {message && (
          <code className="mt-3 inline-block max-w-full truncate rounded bg-black/40 px-2 py-1 text-[10px] text-muted-foreground">
            {message.slice(0, 120)}
          </code>
        )}
      </div>
    </div>
  );
}

function FounderSection() {
  return (
    <section id="founder" className="relative border-t border-white/5 bg-[#0a0a0a] px-4 py-20 md:px-10">
      <div className="mx-auto grid max-w-6xl items-center gap-12 md:grid-cols-[auto_1fr]">
        <div className="relative mx-auto">
          <div className="absolute -inset-3 rounded-full bg-gradient-to-tr from-[var(--netflix-red)] via-transparent to-transparent opacity-60 blur-2xl" />
          <img
            src="/avatar.jpg"
            alt="Dakshina Moorthy Ramesh"
            width={280}
            height={280}
            className="relative h-64 w-64 rounded-full border-4 border-[var(--netflix-red)] object-cover shadow-2xl md:h-72 md:w-72"
          />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.3em] text-[var(--netflix-red)]">
            Meet the Founder
          </p>
          <h2 className="mt-2 font-display text-4xl tracking-wider text-white md:text-5xl">
            Dakshina Moorthy Ramesh
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
            <span className="text-white">MSc AI / NLP candidate at Dublin City University.</span>{" "}
            Former <span className="text-white">Healthcare Data Analyst at IMSCAN Private Ireland Limited</span>,
            where he optimized clinical data pipelines for radiology workflows.
            Off the keyboard, he's a division cricket athlete for{" "}
            <span className="text-white">Lucan Cricket Club</span> — equally
            comfortable chasing a swinging delivery and a swinging hallucination.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            {[
              "AI · NLP",
              "Dublin City University",
              "Healthcare Data",
              "IMSCAN Ireland",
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
            <h3 className="font-display text-2xl tracking-wider text-[var(--netflix-red)]">
              The Problem
            </h3>
            <p className="mt-3 text-muted-foreground leading-relaxed">
              Inside a Dublin radiology unit I watched a model confidently invent
              a patient's medication history. In a cricket forum that same week,
              another model named a manager who'd been sacked 11 months earlier.
              Different stakes, same disease: <span className="text-white">static
              parameters pretending to be reality.</span>
            </p>
          </div>
          <div className="rounded-sm border border-white/10 bg-white/[0.03] p-6">
            <h3 className="font-display text-2xl tracking-wider text-[var(--netflix-red)]">
              The Belief
            </h3>
            <p className="mt-3 text-muted-foreground leading-relaxed">
              One model alone will always drift. <span className="text-white">Two
              adversarial models, forced to cite the same live telemetry, with a
              third sitting in judgment</span> — that's the only honest unit of
              AI inference I trust to make a real-world call.
            </p>
          </div>
        </div>
        <div className="mt-8 rounded-sm border-l-4 border-[var(--netflix-red)] bg-white/[0.04] p-6">
          <p className="font-display text-2xl tracking-wide text-white md:text-3xl">
            “theneed.ai isn't a chatbot. It's a courtroom where AI agents have to
            <span className="text-[var(--netflix-red)]"> prove </span>
            what they say — every single time.”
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
        <Sparkles className="mr-1 inline h-3 w-3 text-[var(--netflix-red)]" />
        theneed.ai — adversarial AI arena · powered by Groq + Tavily live telemetry · © 2026
      </p>
    </footer>
  );
}
