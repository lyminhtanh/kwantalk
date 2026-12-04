---
status: accepted, amended by ADR 0016
---
# Advanced feature guide ships without an LLM first

The in-app advanced feature guide first answers from a small set of bundled markdown pages, found by keyword search in the browser, and replies with step cards and buttons. A free-form LLM answer comes later, through the learner's own Cloudflare Worker (ADR 0004), because the guide must work before that Worker exists and a shared model endpoint would exhaust the free daily quota. The guide only explains and links; the learner performs every change.
