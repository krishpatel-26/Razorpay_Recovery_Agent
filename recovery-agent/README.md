# Recover — Failed Payment Recovery Agent

A small ops tool: paste a list of failed payment transactions, and an AI agent
classifies each failure, decides a recovery action, scores priority, and
drafts the actual outbound recovery message — all in one pass. Built as the
kind of "agent loop" workflow Razorpay's AI Builder listing calls out
(dispute management, failed payment recovery, ops automation).

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000 — works immediately, no API key needed. The
"Run recovery agent" button uses a built-in rule-based engine when no
`ANTHROPIC_API_KEY` is set, so the demo functions with zero credits.

If you later add credits, add `ANTHROPIC_API_KEY` to `.env.local` (see
`.env.example`) and it automatically switches to real Claude reasoning
instead of the rule-based fallback — no code changes needed.

## Deploy (Vercel — fastest path for the application)

1. Push this folder to a new GitHub repo (contents at repo root, not nested).
2. Go to https://vercel.com/new and import the repo.
3. Deploy as-is — no environment variables required. The app runs on the
   rule-based fallback engine out of the box.
4. Optional, once you have credits: add `ANTHROPIC_API_KEY` in the project's
   Environment Variables and redeploy to switch to live Claude reasoning.
5. You'll get a live `https://your-app.vercel.app` link — that's what goes
   in the "Show us the magic" field.

## What to submit

- The live Vercel link. It works out of the box, no key required.
- Optionally, a 60–90 second screen recording as backup: paste demo data (or
  use the prefilled sample), click "Run recovery agent," expand a row to show
  the drafted message, click "Mark recovered" to show the at-risk number drop.

## Notes

- No database, no auth — this is a demo surface, all state is in-memory.
- The app ships with a deterministic rule-based recovery engine
  (`ruleBasedFallback` in `app/api/analyze/route.js`) that mirrors what the
  AI would decide — reason classification, priority scoring, drafted
  messages — so it's a fully working agent even without API credits. Add
  `ANTHROPIC_API_KEY` any time to upgrade to live Claude reasoning.
- The API key (if you add one) stays server-side; it's never exposed to the
  browser.
- Swap `SEED` in `app/page.js` for your own sample data if you want a
  different story (e.g. subscription failures, EMI defaults).
