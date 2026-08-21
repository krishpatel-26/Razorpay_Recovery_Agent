// Rule-based fallback so the demo works with zero API credits.
// Mirrors the shape the AI would return, using deterministic heuristics
// on reason + amount instead of a model call.
function ruleBasedFallback(transactions) {
  const REASON_RULES = {
    "insufficient funds": {
      category: "Insufficient funds",
      action: "send_payment_link",
      likelihood: "medium",
      reasoning:
        "Funds issue is often temporary — a payment link timed for payday or a retry window tends to convert.",
    },
    "bank timeout": {
      category: "Bank timeout",
      action: "retry_now",
      likelihood: "high",
      reasoning: "Timeouts are usually transient infrastructure blips, not customer-side problems — an immediate retry often succeeds.",
    },
    "otp mismatch": {
      category: "OTP mismatch",
      action: "send_payment_link",
      likelihood: "high",
      reasoning: "Customer intent was clearly there; a fresh payment link removes the friction that caused the OTP failure.",
    },
    "card expired": {
      category: "Card expired",
      action: "manual_followup",
      likelihood: "medium",
      reasoning: "Needs the customer to switch payment methods — worth a direct nudge rather than an automatic retry.",
    },
    "risk block": {
      category: "Risk block",
      action: "manual_followup",
      likelihood: "low",
      reasoning: "Flagged by risk systems — needs manual review before any recovery attempt to avoid repeat blocks.",
    },
    "network error": {
      category: "Network error",
      action: "retry_now",
      likelihood: "high",
      reasoning: "Transient connectivity issue on either side — an immediate retry has a high chance of clearing it.",
    },
    "limit exceeded": {
      category: "Limit exceeded",
      action: "send_payment_link",
      likelihood: "medium",
      reasoning: "Customer likely needs a different card or account — a link lets them choose an alternate method.",
    },
  };

  const DEFAULT_RULE = {
    category: "Unclassified",
    action: "manual_followup",
    likelihood: "low",
    reasoning: "Reason wasn't recognized — routed to manual review to avoid guessing.",
  };

  const MESSAGE_TEMPLATES = {
    send_payment_link: (name, amount) =>
      `Hi ${name}, your payment of ₹${amount.toLocaleString("en-IN")} didn't go through. Here's a fresh link to complete it whenever you're ready: [link]`,
    manual_followup: (name, amount) =>
      `Hi ${name}, we noticed your ₹${amount.toLocaleString("en-IN")} payment didn't complete. Let us know if you'd like a hand sorting it out — happy to help.`,
  };

  return transactions.map((t) => {
    const key = (t.reason || "").toLowerCase().trim();
    const rule = REASON_RULES[key] || DEFAULT_RULE;
    const amount = Number(t.amount) || 0;

    // priority: bigger amount + higher likelihood = higher score
    const likelihoodWeight = { high: 1, medium: 0.6, low: 0.25 }[rule.likelihood];
    const amountScore = Math.min(amount / 700, 60); // caps around ₹42k+
    const priority_score = Math.round(Math.min(100, amountScore * likelihoodWeight + 20));

    const action = amount < 800 && rule.action !== "retry_now" ? "write_off" : rule.action;
    const drafted_message =
      action === "send_payment_link" || action === "manual_followup"
        ? MESSAGE_TEMPLATES[action](t.customer, amount)
        : "";

    return {
      id: t.id,
      reason_category: rule.category,
      recovery_action: action,
      priority_score,
      recovery_likelihood: rule.likelihood,
      drafted_message,
      reasoning:
        action === "write_off"
          ? `Amount is too small to justify recovery effort. ${rule.reasoning}`
          : rule.reasoning,
    };
  });
}

export async function POST(req) {
  try {
    const { transactions } = await req.json();

    if (!Array.isArray(transactions) || transactions.length === 0) {
      return Response.json({ error: "No transactions provided." }, { status: 400 });
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      // No credits/key configured yet — serve the rule-based fallback so
      // the live demo still works end-to-end for anyone who clicks it.
      const results = ruleBasedFallback(transactions);
      return Response.json({ results, mode: "fallback" });
    }

    const systemPrompt = `You are a payment recovery ops analyst for an Indian payments company (like Razorpay).
For each failed transaction, decide:
- reason_category: one short label (e.g. "Insufficient funds", "Bank timeout", "OTP mismatch", "Card expired", "Risk block", "Network error", "Limit exceeded")
- recovery_action: one of ["retry_now", "send_payment_link", "manual_followup", "write_off"]
- priority_score: integer 0-100, how worth pursuing this is (weigh amount, likely recoverability, and customer signal)
- recovery_likelihood: "high" | "medium" | "low"
- drafted_message: a short, warm, specific outbound message (SMS/WhatsApp length, under 300 characters) to send the customer, referencing their situation naturally. Only write one if recovery_action is send_payment_link or manual_followup, otherwise empty string.
- reasoning: one sentence, plain language, on why you chose this action.

Return ONLY a JSON array, one object per transaction in the same order, with keys: id, reason_category, recovery_action, priority_score, recovery_likelihood, drafted_message, reasoning. No markdown, no prose, no code fences.`;

    const userPrompt = `Transactions:\n${JSON.stringify(transactions, null, 2)}`;

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 4000,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return Response.json({ error: `Claude API error: ${errText}` }, { status: 502 });
    }

    const data = await response.json();
    const textBlock = data.content?.find((b) => b.type === "text");
    let raw = textBlock?.text || "[]";
    raw = raw.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "");

    let results;
    try {
      results = JSON.parse(raw);
    } catch (e) {
      // If the model call is set up but glitches, don't dead-end the demo —
      // fall back to the rule-based engine instead.
      results = ruleBasedFallback(transactions);
      return Response.json({ results, mode: "fallback" });
    }

    return Response.json({ results, mode: "ai" });
  } catch (err) {
    return Response.json({ error: err.message || "Unknown server error." }, { status: 500 });
  }
}
