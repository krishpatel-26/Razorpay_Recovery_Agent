"use client";

import { useState, useMemo } from "react";

const SEED = `Aarav Mehta, 4200, insufficient funds, 2026-08-18 09:14
Priya Nair, 18500, bank timeout, 2026-08-18 10:02
Rohan Kulkarni, 950, OTP mismatch, 2026-08-18 11:47
Sana Sheikh, 62000, card expired, 2026-08-18 13:20
Vikram Rao, 2100, insufficient funds, 2026-08-18 14:05
Divya Iyer, 8700, risk block, 2026-08-18 15:33
Karan Malhotra, 34500, network error, 2026-08-19 08:11
Neha Joshi, 1500, OTP mismatch, 2026-08-19 09:40
Farhan Ali, 12800, limit exceeded, 2026-08-19 10:58
Meera Pillai, 5600, bank timeout, 2026-08-19 12:22`;

function parseTransactions(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, i) => {
      const parts = line.split(",").map((p) => p.trim());
      const [customer, amount, reason, timestamp] = parts;
      return {
        id: `txn_${i + 1}`,
        customer: customer || "Unknown",
        amount: Number(amount) || 0,
        reason: reason || "unspecified",
        timestamp: timestamp || "",
      };
    });
}

function formatINR(n) {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

export default function Page() {
  const [inputText, setInputText] = useState(SEED);
  const [transactions, setTransactions] = useState([]);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(null);
  const [recoveredIds, setRecoveredIds] = useState(new Set());
  const [mode, setMode] = useState(null);

  const merged = useMemo(() => {
    const byId = Object.fromEntries(results.map((r) => [r.id, r]));
    return transactions.map((t) => ({ ...t, ...(byId[t.id] || {}) }));
  }, [transactions, results]);

  const atRisk = useMemo(() => {
    return merged
      .filter((t) => !recoveredIds.has(t.id) && t.recovery_action !== "write_off")
      .reduce((sum, t) => sum + (t.amount || 0), 0);
  }, [merged, recoveredIds]);

  const totalAmount = useMemo(
    () => transactions.reduce((sum, t) => sum + (t.amount || 0), 0),
    [transactions]
  );

  async function runAgent() {
    setError("");
    setLoading(true);
    setResults([]);
    setRecoveredIds(new Set());
    const parsed = parseTransactions(inputText);
    setTransactions(parsed);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transactions: parsed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Something went wrong.");
      } else {
        setResults(data.results || []);
        setMode(data.mode || null);
      }
    } catch (e) {
      setError(e.message || "Network error.");
    } finally {
      setLoading(false);
    }
  }

  function markRecovered(id) {
    setRecoveredIds((prev) => new Set(prev).add(id));
  }

  const sorted = [...merged].sort(
    (a, b) => (b.priority_score || 0) - (a.priority_score || 0)
  );

  return (
    <main className="wrap">
      <div className="topbar">
        <div className="brand">
          <span className="brand-mark">AGENT</span>
          <span className="brand-name">Recover</span>
        </div>
        <span className="brand-sub">failed payment recovery, drafted in seconds</span>
      </div>

      <div className="hero">
        <div className="hero-label">Recoverable revenue at risk</div>
        <div className={`hero-number ${merged.length && atRisk === 0 ? "zero" : ""}`}>
          {merged.length ? formatINR(atRisk) : "—"}
        </div>
        <div className="hero-meta">
          <span><b>{merged.length}</b> failed transactions</span>
          <span><b>{recoveredIds.size}</b> marked recovered</span>
          <span>total volume <b>{merged.length ? formatINR(totalAmount) : "—"}</b></span>
        </div>
      </div>

      <div className="panel">
        <div className="panel-title">Failed transactions</div>
        <div className="panel-hint">
          One per line — customer, amount, failure reason, timestamp. Paste your own or run the demo data below.
        </div>
        <textarea
          className="ledger-input"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          spellCheck={false}
        />
        <div className="panel-actions">
          <button className="btn-run" onClick={runAgent} disabled={loading}>
            {loading ? "Analyzing…" : "Run recovery agent"}
          </button>
          <button className="btn-text" onClick={() => setInputText(SEED)}>
            reset to demo data
          </button>
          {mode && (
            <span className="mode-flag mono">
              {mode === "ai" ? "● claude reasoning" : "● rule-based engine"}
            </span>
          )}
        </div>
        {error && <div className="error-msg">{error}</div>}
      </div>

      {merged.length > 0 && results.length > 0 && (
        <>
          <div className="ledger-head">
            <span className="ledger-title">Recovery queue</span>
            <span className="ledger-count">sorted by priority</span>
          </div>

          {sorted.map((t) => {
            const isOpen = openId === t.id;
            const isDone = recoveredIds.has(t.id);
            return (
              <div className={`row ${isDone ? "done" : ""}`} key={t.id}>
                <div
                  className="row-main"
                  onClick={() => setOpenId(isOpen ? null : t.id)}
                >
                  <div className="row-customer">
                    <span className={`row-name ${isDone ? "strike" : ""}`}>{t.customer}</span>
                    <span className="row-reason">{t.reason_category || t.reason}</span>
                  </div>
                  <span className="row-amount">{formatINR(t.amount)}</span>
                  <span className={`badge ${t.recovery_action || ""}`}>
                    {(t.recovery_action || "").replace(/_/g, " ") || "…"}
                  </span>
                  <div className="priority-bar">
                    <div
                      className="priority-fill"
                      style={{ width: `${t.priority_score || 0}%` }}
                    />
                  </div>
                  <span className="mono row-reason">{t.recovery_likelihood || ""}</span>
                </div>

                {isOpen && (
                  <div className="row-expand">
                    <div className="row-expand-label">why</div>
                    <div className="row-reasoning">{t.reasoning}</div>

                    {t.drafted_message && (
                      <>
                        <div className="row-expand-label">drafted message</div>
                        <div className="row-message">{t.drafted_message}</div>
                      </>
                    )}

                    <div className="row-buttons">
                      <button
                        className="btn-small primary"
                        onClick={(e) => {
                          e.stopPropagation();
                          markRecovered(t.id);
                        }}
                        disabled={isDone}
                      >
                        {isDone ? "Marked recovered" : "Mark recovered"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      {merged.length === 0 && (
        <div className="empty-state">Run the agent to build your recovery queue.</div>
      )}
    </main>
  );
}
