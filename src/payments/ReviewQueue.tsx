import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import {
  bucket,
  dateLabel,
  labels,
  money,
  payment,
  message,
  type Transfer,
} from "./api";
import { BankIcon, ErrorNote, Loading } from "./Common";

function Receipt({ path }: { path: string }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let local = "";
    supabase.storage
      .from(bucket)
      .download(path)
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data || data.type !== "image/jpeg")
          return setError(
            "Receipt unavailable. Refresh and check before approving.",
          );
        local = URL.createObjectURL(data);
        setUrl(local);
      })
      .catch(() => {
        if (active) setError("Unable to load receipt.");
      });
    return () => {
      active = false;
      if (local) URL.revokeObjectURL(local);
    };
  }, [path]);
  if (error) return <ErrorNote error={error} />;
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" className="up-receipt">
      <img
        width={540}
        height={540}
        alt="Customer payment screenshot"
        src={url}
      />
      Open full screenshot ↗
    </a>
  ) : (
    <Loading />
  );
}

const normalize = (s: string) => s.trim().replace(/\s+/g, " ").toUpperCase();
function Review({
  item: t,
  done,
}: {
  item: Transfer;
  done: (msg: string) => void;
}) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const tests = [
    {
      name: "amount",
      label: "Amount received (PKR)",
      match: (s: string) => Number(s) === Number(t.amount),
    },
    {
      name: "receiver",
      label: "Receiving account · last 4",
      match: (s: string) => normalize(s) === t.account_no.slice(-4),
    },
    {
      name: "holder",
      label: "Sender’s account title",
      match: (s: string) => normalize(s) === normalize(t.sender),
    },
    {
      name: "bank",
      label: "Sending bank or wallet",
      match: (s: string) => normalize(s) === normalize(t.bank),
    },
    {
      name: "last4",
      label: "Sender · last 4 digits",
      match: (s: string) => s === t.last4,
    },
    {
      name: "reference",
      label: "Statement transaction ID",
      match: (s: string) =>
        /^[A-Z0-9][A-Z0-9./_-]{3,63}$/.test(normalize(s)) &&
        (!t.claimed_ref || normalize(s) === t.claimed_ref),
    },
  ];
  const valid =
    checked && tests.every((test) => test.match(fields[test.name] || ""));
  async function review(e: FormEvent, op: "approve" | "return") {
    e.preventDefault();
    if (busy || (op === "approve" ? !valid : reason.trim().length < 4)) return;
    setBusy(true);
    setError("");
    try {
      const result = await payment(op, {
        id: t.order_id,
        revision: t.revision,
        ...fields,
        checked,
        reason,
      });
      done(
        t.order_number +
          (result === "paid"
            ? " · Payment verified and order confirmed."
            : " · Sent back for correction."),
      );
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }
  return (
    <div className="up-stack up-enter">
      <section className="up-card">
        <div className="up-row">
          <h2>{t.order_number}</h2>
          <span className={"up-pill " + t.state}>{labels[t.state]}</span>
        </div>
        <div className="up-amount">
          <span>Order amount</span>
          <strong>{money(t.amount)}</strong>
        </div>
        <div className="up-row">
          <BankIcon name={t.institution} />
          <div className="up-grow">
            <small>Receiving account · {t.institution}</small>
            <b>{t.recipient}</b>
            <p>{t.account_no}</p>
          </div>
        </div>
        <div className="up-rule" />
        <div>
          <small>Customer’s sender details</small>
          <strong>{t.sender}</strong>
          <p>
            {t.bank} · •••• {t.last4}
          </p>
        </div>
        <div>
          <small>Transaction ID</small>
          <strong>{t.claimed_ref ?? "Screenshot only"}</strong>
        </div>
        <small>Updated {dateLabel(t.updated_at)} PKT</small>
        {t.proof && <Receipt path={t.proof} />}
        {t.reason && <p className="up-alert">{t.reason}</p>}
        {t.verified_ref && (
          <p className="up-hint">Verified reference · {t.verified_ref}</p>
        )}
      </section>
      {t.state === "review" && (
        <>
          <form
            className="up-card"
            onSubmit={(e) => void review(e, "approve")}
            autoComplete="off"
          >
            <h2>Match the statement</h2>
            <p>
              Enter the credit from Umeed’s own account statement. A customer
              screenshot alone cannot confirm receipt.
            </p>
            <div className="up-fields">
              {tests.map(({ name, label, match }) => {
                const value = fields[name] ?? "";
                return (
                  <label key={name}>
                    {label}
                    <input
                      name={name}
                      maxLength={
                        name === "last4" || name === "receiver" ? 4 : 90
                      }
                      autoComplete="off"
                      inputMode={
                        name === "amount"
                          ? "decimal"
                          : name === "last4"
                            ? "numeric"
                            : "text"
                      }
                      value={value}
                      required
                      aria-invalid={!!value && !match(value)}
                      onChange={(e) => {
                        setFields({ ...fields, [name]: e.target.value });
                        setChecked(false);
                      }}
                    />
                    {value && (
                      <small className={match(value) ? "up-match" : "up-warn"}>
                        {match(value)
                          ? name === "reference" && !t.claimed_ref
                            ? "✓ Format valid"
                            : "✓ Matches"
                          : "Check this field"}
                      </small>
                    )}
                  </label>
                );
              })}
            </div>
            <label className="up-choice">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
              />
              I verified this credit in the receiving account, including the
              destination, sender and reference.
            </label>
            <button className="up-btn" disabled={busy || !valid}>
              Verify and confirm order ✓
            </button>
          </form>
          <ErrorNote error={error} />
          <form className="up-card" onSubmit={(e) => void review(e, "return")}>
            <h3>Details don’t match?</h3>
            <label>
              Message to customer
              <textarea
                required
                minLength={4}
                maxLength={350}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain what needs correcting. Do not request another payment."
              />
            </label>
            <button
              className="up-btn up-outline"
              disabled={busy || reason.trim().length < 4}
            >
              Return for correction
            </button>
          </form>
        </>
      )}
    </div>
  );
}

export default function ReviewQueue() {
  const [state, setState] = useState("review");
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<Transfer[] | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState("");
  const current = items?.find((i) => i.order_id === selected) ?? items?.[0];
  useEffect(() => {
    let active = true;
    payment("queue", { state, offset })
      .then((rows) => {
        if (active) {
          setItems(rows);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    return () => {
      active = false;
    };
  }, [state, version, offset]);
  function reload(msg = "") {
    setNotice(msg);
    setItems(null);
    setError("");
    setVersion((v) => v + 1);
  }
  return (
    <>
      <div className="up-row">
        <select
          aria-label="Review status"
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            setOffset(0);
            setSelected("");
            reload();
          }}
        >
          <option value="review">Awaiting review</option>
          <option value="correction">Returned for correction</option>
          <option value="paid">Verified payments</option>
        </select>
        <button type="button" className="up-link" onClick={() => reload()}>
          ↻ Refresh
        </button>
      </div>
      {notice && (
        <div role="status" className="up-hint">
          {notice}
        </div>
      )}
      <ErrorNote error={error} />
      {!items && !error && <Loading />}
      {items?.length === 0 && (
        <section className="up-card">
          <h2>No payments in this list</h2>
          <p>
            Submitted receipts and transaction IDs appear under Awaiting review.
          </p>
        </section>
      )}
      <div className="up-columns up-queue">
        <div className="up-stack">
          {items?.map((i) => (
            <button
              type="button"
              key={i.order_id}
              className="up-card up-entry"
              aria-pressed={current?.order_id === i.order_id}
              onClick={() => {
                setSelected(i.order_id);
                document
                  .getElementById("review-details")
                  ?.scrollIntoView({ block: "start" });
              }}
            >
              <div className="up-row">
                <strong>{i.order_number}</strong>
                <b>{money(i.amount)}</b>
              </div>
              <div className="up-row">
                <small>
                  {i.institution} · {i.account_no.slice(-4)}
                </small>
                <small>{dateLabel(i.updated_at)}</small>
              </div>
            </button>
          ))}
          <div className="up-row">
            {offset > 0 && (
              <button
                onClick={() => {
                  setOffset(offset - 30);
                  reload();
                }}
              >
                Previous
              </button>
            )}
            {items?.length === 30 && (
              <button
                onClick={() => {
                  setOffset(offset + 30);
                  reload();
                }}
              >
                Next
              </button>
            )}
          </div>
        </div>
        <div id="review-details">
          {current && (
            <Review
              key={current.order_id + "-" + current.revision}
              item={current}
              done={reload}
            />
          )}
        </div>
      </div>
    </>
  );
}
