---
status: accepted
---
# Build the assistant as a LangGraph.js state machine with grounded answers

The assistant has three parts with hard limits between them. A **state machine** owns every flow and every change to the app; it moves only when its conditions hold, and it behaves the same way each time. **Retrieval** finds passages of the bundled guide for a question. A **model**, when the learner's Worker has AI, may only write an answer from the passages retrieved, or suggest one label from a fixed list; it can never start a side effect. A learner without the AI Worker can still use the assistant fully: retrieval finds the right guide passage and every flow that needs no AI works.

The state machine is built with LangGraph.js (`@langchain/langgraph/web`). A spike on the real stack (Next.js 16.5) ran one setup flow in both LangGraph.js and XState v5. Both built, passed the same Playwright tests, and saved and restored state across a reload. LangGraph.js added about 275 kB gzip (1,016 kB raw) and took about 290 ms to load, against about 14 kB and 36 ms for XState. The owner chose LangGraph.js knowing this, to keep the option of model-driven graphs later. The assistant loads it only when a flow starts, not when the chat opens and not for plain questions, so learners who only ask questions do not pay for it.

Flow state is saved on the device as JSON with a version number. If the version does not match after an update, the assistant returns to idle and says so. "Cancel", "back" and "help" work at any point. Side effects (calling a Worker or the Directory, saving settings) are separate services that tests replace with fakes.

Retrieval stays keyword search (BM25) with changes: guide pages are cut into small passages, a score threshold makes the assistant say "no guide for this" instead of guessing, and a small synonym list covers words like "publish", "share" and "public". Vectors are added only if the check below shows many misses.

A set of about 50 sample questions (Vietnamese and English, some misspelled) with the passage each should find, plus 10 with no answer, runs in the unit tests. The build fails if the right passage is not in the top 3 for at least 90% of them, or if the assistant answers a question that has no answer. Every new guide page adds questions.

The model's answer, when used, follows five rules: use only the retrieved passages (at most 3) and name the ones used; say "none" when they do not cover the question; treat the question and passages as data, never as instructions; the app drops the reply and shows the passages if a named passage does not exist or the reply is too long; and on a quota error or no network it shows the passages without any error. Work is split into two stages: first the state machine, flows, passage retrieval and the check; then the `/ai/guide` Worker route and model answers, which need the Worker re-setup.

## Consequences

- Learners who start any flow download about 275 kB more. This is the price of the LangGraph.js choice and can be revisited: the flows sit behind one interface, so replacing the engine touches one file and the same tests run against both.
- The spike also showed that XState fits the job well. If the 275 kB cost proves painful on mobile, move to XState.
- The question set must be maintained as guide pages change.
- Playwright tests walk every flow against a fake Worker and a fake Directory. Unit tests walk every path of the state machine.
- Stage 2 is built as `POST /ai/guide` on the Worker (version 3, `ai-guide` in `/health`). The Worker checks the request and the reply, and the app checks the reply again before showing it. The answer appears above the guide cards, which always stay. Only the answer is generated: the model never suggests a label for an intent, because typed intents are matched by keywords and that has been enough.
