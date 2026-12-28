# Real-Time Showdown

Re-architect the multi-agent execution workspace into an ultra-reliable, real-time grounded 2-Model Adversarial Arena powered by Groq and live search telemetry. Eradicate all static-parameter hallucinations (such as fabricated manager names, fake winning streaks, or fictional statistics) by implementing an unyielding real-time validation pipeline.

Implement the entire application state, layout, and orchestration mechanics using this precise technical blueprint:

### 1. The Missing Architecture: Real-Time Search Grounding Layer

- Intercept the user's submission inside the primary action handler immediately before the LLMs execute.

- Fire an automated, background search query to the Tavily or Serper API endpoint. The orchestration engine must append the current year (2026) to the query context natively (e.g., if the user asks about the World Cup, fetch: "Current FIFA World Rankings June 2026, 2026 World Cup group stage results, active manager name, and live team form").

- Compress the returned search results into a clean, markdown-formatted string block saved into a global runtime variable titled `[REAL-TIME GROUNDED TELEMETRY CONTEXT]`.

- Inject this identical data block directly into the system payloads of BOTH competing models.

### 2. Multi-Agent Dual-Engine Core Arena (Parallel Execution)

Configure the submission router to spin up two parallel execution streams targeting these precise Groq models. Force both agents to strictly rely on the live search context to prove their arguments:

- **Agent 01: The Brutal Critic (Model: `llama-3.3-70b-versatile`)**

  * *System Prompt Constraints:* "You are The Brutal Critic. Your explicit mandate is to analyze the user's prompt strictly using the verified facts provided in [REAL-TIME GROUNDED TELEMETRY CONTEXT]. You are explicitly banned from inventing fictional statistics, naming incorrect active managers, or claiming unverified match streaks. You must use the live data stats provided in the context payload to prove your arguments are factually correct. Dismantle mainstream assumptions by referencing these real-time metrics. Respond initially in English."

- **Agent 02: The Lightweight Strategist (Model: `llama-3.1-8b-instant`)**

  * *System Prompt Constraints:* "You are The Lightweight Strategist. Your explicit mandate is to use the verified, live facts within [REAL-TIME GROUNDED TELEMETRY CONTEXT] to map out a highly practical, data-backed predictive analysis or execution roadmap. You must explicitly cite the live numbers and stats from the context payload to ground your answers in truth. Do not guess or extrapolate beyond the provided telemetry. Respond initially in English."

### 3. Asynchronous Resilience (Promise.allSettled)

- Do not use fragile `Promise.all` groupings inside the streaming controller. Wrap the parallel model execution loop inside a robust `Promise.allSettled` block.

- If either Groq node encounters an API error, a token boundary limit, or a 429 Rate Limit block, intercept the exception locally.

- Apply a elegant, localized conditional state placeholder (e.g., "Re-tuning Agent Signal...") over the failing layout container. Allow the surviving operational agent container to successfully compile its data string and pass it cleanly down to the final Meta-Judge phase without crashing the runtime environment.

### 4. Automated Meta-Judge Synthesis Pipeline & Presentation Drawer

- The exact millisecond both active agent streams resolve or settle, automatically trigger a third, independent arbitration request to `llama-3.3-70b-versatile` acting as the Supreme Meta-Judge.

- Programmatically force the UI view state (`setIsOpen(true)`) to automatically slide open a prominent presentation drawer or overlay panel as soon as the Meta-Judge text stream begins to resolve.

- Instruct the Meta-Judge to evaluate both agent outputs and enforce a strict structural output scheme:

  * `### 🏆 THE WINNING ANSWER` -> Lead with an absolute, non-neutral decision declaring which model had the superior, more factually grounded argument. Diplomatic ties or middle-ground answers are completely banned.

  * `### 📊 DATA & EVIDENCE` -> Construct a clean markdown table parsing the key live metrics used by the models.

  * `### 🎯 BOTTOM LINE` -> Output short bullet points exposing where either model drifted from its assigned persona or failed to align with real-time reality.

### 5. Deterministic Native Localizer (Zero External API Translation Costs)

- Completely strip away any remaining legacy translation infrastructure running through Google Cloud Translation REST endpoints or unverified open-source packages.

- Directly underneath each individual model display card, render five language toggle tags (Tamil 🇮🇳, Gaeilge 🇮🇪, Deutsch 🇩🇪, Français 🇫🇷, 中文 🇨🇳) along with an "↺ Original" restoration element.

- When clicked, extract the current target card's state text content and pass it directly to Groq's high-velocity `llama-3.1-8b-instant` with this instruction payload: "Translate the following text directly into [Target Language]. Output ONLY the raw processed translation text. Do not include any introductory commentary, metadata wrappers, or pleasantries."

- Instantly swap the card container's rendered view state with the returned text stream.

### 6. Founder Profile Canvas Preservation

- Keep the "Meet the Founder" display components completely protected and pristine during this architectural refactor. Maintain the verbatim profile details for Dakshina Moorthy Ramesh (MSc AI/NLP candidate at Dublin City University, former Healthcare Data Analyst at IMSCAN Private Ireland Limited optimizing clinical data pipelines, and division cricket athlete for Lucan Cricket Club) centered elegantly around the `/avatar.jpg` asset placement.

i need it in a netlfix themed...and give a vision of why i started theneed.ai

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://theneedai.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/9d12f657-7e5e-4e57-8769-012501dccfe7).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
