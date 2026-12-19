import { Link, useParams } from "react-router-dom";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { supabase } from "../lib/supabase";
import {
  payment,
  money,
  message,
  uploadReceipt,
  labels,
  dateLabel,
  type Order,
} from "./api";
import {
  Page,
  ErrorNote,
  Loading,
  SignIn,
  Steps,
  Sender,
  ImageInput,
  BankIcon,
  Glyph,
} from "./Common";

type Details = NonNullable<Order["transfer"]>;

function Proof({
  transfer: t,
  onChange,
}: {
  transfer: Details;
  onChange: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const uploaded = useRef<{ file: File; path: string } | null>(null);
  const correct = t.state === "correction";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const file = (form.elements.namedItem("proof") as HTMLInputElement)
      .files?.[0];
    const reference = String(data.get("reference") ?? "").trim();
    if (!file && !reference)
      return setError(
        "Attach your payment screenshot or enter the transaction ID.",
      );
    setBusy(true);
    setError("");
    try {
      if (file && file !== uploaded.current?.file)
        uploaded.current = {
          file,
          path: await uploadReceipt(file, t.order_id),
        };
      await payment("submit", {
        id: t.order_id,
        revision: t.revision,
        bank: data.get("bank"),
        holder: data.get("holder"),
        last4: data.get("last4"),
        reference,
        proof: file ? uploaded.current?.path : null,
      });
      await onChange();
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function cancel() {
    if (
      busy ||
      !confirm("Cancel this order only if you haven’t sent money. Continue?")
    )
      return;
    setBusy(true);
    try {
      await payment("cancel", { id: t.order_id, revision: t.revision });
      await onChange();
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="up-stack">
      {correct ? (
        <section className="up-card">
          <h2>Update your payment details</h2>
          <div className="up-alert">{t.reason}</div>
          <strong>Don’t pay again.</strong>
          <p>
            Correct the sender details or attach clearer proof of the original
            payment.
          </p>
        </section>
      ) : (
        <section className="up-card">
          <div className="up-row">
            <BankIcon name={t.institution} />
            <div className="up-grow">
              <small>Send to</small>
              <h2>{t.institution}</h2>
            </div>
          </div>
          <div className="up-destination">
            <small>Account title</small>
            <strong>{t.recipient}</strong>
            <small>Account number / IBAN</small>
            <div className="up-row">
              <strong className="up-account">{t.account_no}</strong>
              <button
                type="button"
                className="up-link"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(t.account_no);
                    setCopied(true);
                  } catch {
                    setError("Select and copy the account number above.");
                  }
                }}
              >
                {copied ? "Copied ✓" : "Copy"}
              </button>
            </div>
          </div>
          {t.qr && (
            <div className="up-qr">
              <img
                width={230}
                height={230}
                src={t.qr}
                alt={"Receiving QR for " + t.recipient}
              />
              <a href={t.qr} download={t.order_number + "-QR.png"}>
                ↓ Save QR
              </a>
            </div>
          )}
          <p>
            In your bank or wallet app, check the account title and number, then
            send <b>{money(t.amount)}</b> once. Return here to submit proof
            before the timer ends.
          </p>
        </section>
      )}
      <form className="up-card" onSubmit={submit}>
        <h2>{correct ? "Resubmit proof" : "After you’ve paid"}</h2>
        <p>Check that these details match the account you paid from.</p>
        <Sender previous={t} />
        <div className="up-rule" />
        <label>
          Transaction ID
          <input
            name="reference"
            autoComplete="off"
            defaultValue={t.claimed_ref || ""}
            minLength={4}
            maxLength={64}
            placeholder="Reference from your receipt"
          />
        </label>
        <div className="up-or">or</div>
        <ImageInput name="proof" label="Payment screenshot" />
        <small>
          Hide balances and unrelated information. Never share a PIN, password
          or OTP.
        </small>
        <ErrorNote error={error} />
        <button className="up-btn" disabled={busy}>
          {busy
            ? "Submitting…"
            : correct
              ? "Resubmit for review →"
              : "Submit for review →"}
        </button>
        {!correct && (
          <button
            className="up-link"
            type="button"
            disabled={busy}
            onClick={cancel}
          >
            I haven’t paid · Cancel order
          </button>
        )}
      </form>
    </div>
  );
}

function TransferState({
  t,
  reload,
}: {
  t: Details;
  reload: () => Promise<void>;
}) {
  const paid = t.state === "paid";
  const waiting = t.state === "review";
  if (t.state === "pending" || t.state === "correction")
    return <Proof transfer={t} onChange={reload} />;
  return (
    <section role="status" className="up-card up-center">
      {(paid || waiting) && <Glyph verified={paid} />}
      <h2>
        {paid
          ? "Payment verified"
          : waiting
            ? "Your payment is under review"
            : labels[t.state]}
      </h2>
      {paid ? (
        <>
          <p>
            Umeed has confirmed receipt of <b>{money(t.amount)}</b> from{" "}
            {t.bank} ending in {t.last4}.
          </p>
          <div className="up-hint">
            Transaction ID · {t.verified_ref}
            <br />
            {t.reviewed_at && dateLabel(t.reviewed_at)}
          </div>
          <button
            type="button"
            className="up-btn up-outline"
            onClick={() => window.print()}
          >
            Print receipt
          </button>
        </>
      ) : waiting ? (
        <>
          <p>
            We’ll match the transfer with the receiving account’s statement. You
            can return through My orders.
          </p>
          <p className="up-hint">No further transfer is needed.</p>
          <button
            className="up-link"
            type="button"
            onClick={() => void reload()}
          >
            Refresh status
          </button>
        </>
      ) : (
        <>
          <p>
            This payment window is closed. If you already paid,{" "}
            <Link to="/contact">contact Umeed</Link>
            with your order number and transaction ID. Don’t send money again.
          </p>
          <Link to="/marketplace/shop" className="up-btn">
            Back to shop
          </Link>
        </>
      )}
    </section>
  );
}

export default function OrderDetails() {
  const { id } = useParams();
  if (!id || !/^[0-9a-f-]{36}$/i.test(id))
    return (
      <Page title="Order unavailable">
        <Link to="/marketplace/orders">My orders</Link>
      </Page>
    );
  return <DetailsPage key={id} id={id} />;
}
function DetailsPage({ id }: { id: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const deadline = useRef(0);
  const sequence = useRef(0);
  const mounted = useRef(false);
  const load = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const data = await payment("status", { id });
      if (!mounted.current || sequence.current !== request) return;
      const left =
        data.transfer?.state === "pending"
          ? Date.parse(data.transfer.expires_at) - Date.parse(data.server_time)
          : 0;
      deadline.current = Date.now() + left;
      setSeconds(Math.max(0, Math.ceil(left / 1000)));
      setOrder(data);
      setError("");
    } catch (e) {
      if (mounted.current && sequence.current === request) setError(message(e));
    }
  }, [id]);
  useEffect(() => {
    let active = true;
    mounted.current = true;
    supabase.auth
      .getUser()
      .then(({ data: { user } }) => {
        if (active) {
          if (user) void load();
          else setSignedOut(true);
        }
      })
      .catch((e) => setError(message(e)));
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [load]);
  const t = order?.transfer;
  const state = t?.state;
  useEffect(() => {
    if (state !== "pending" && state !== "review") return;
    const timer = setInterval(
      () => {
        if (state === "review") {
          if (!document.hidden) void load();
          return;
        }
        const left = Math.ceil((deadline.current - Date.now()) / 1000);
        setSeconds(Math.max(0, left));
        if (left <= 0) {
          clearInterval(timer);
          void load();
        }
      },
      state === "review" ? 12000 : 1000,
    );
    function refresh() {
      if (!document.hidden) void load();
    }
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [state, load]);
  const closed = state === "pending" && seconds <= 0;
  const time = [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return (
    <Page title={order ? `Order ${order.order_number}` : "Order details"}>
      {signedOut && <SignIn next={"/marketplace/orders/" + id} />}
      {error && (
        <>
          <ErrorNote error={error} />
          <button className="up-link" onClick={() => void load()}>
            Refresh
          </button>
        </>
      )}
      {!order && !signedOut && !error && <Loading />}
      {order && (
        <>
          {t && !["expired", "cancelled"].includes(t.state) && (
            <Steps
              step={t.state === "paid" ? 3 : t.state === "review" ? 2 : 1}
            />
          )}
          <div className="up-columns">
            <aside className="up-stack">
              <section className="up-amount">
                <div className="up-row">
                  <span>
                    {t?.state === "paid"
                      ? "Amount received"
                      : state === "pending" && !closed
                        ? "Amount to send"
                        : "Order total"}
                  </span>
                  {state === "pending" && !closed && (
                    <b className="up-timer">{time} left</b>
                  )}
                </div>
                <strong>{money(order.amount)}</strong>
                <div>{t ? labels[t.state] : "Cash on delivery"}</div>
                {state === "pending" && (
                  <progress
                    value={seconds}
                    max={600}
                    aria-label="Payment time remaining"
                  />
                )}
              </section>
              <section className="up-card">
                <h2>Order details</h2>
                {order.items.map((i, n) => (
                  <div className="up-row" key={n}>
                    <span>
                      {i.qty} × {i.name}
                      {i.variant ? " · " + i.variant : ""}
                    </span>
                    <b>{money(i.total)}</b>
                  </div>
                ))}
                <div className="up-row">
                  <span>Delivery</span>
                  <b>{money(order.delivery_fee)}</b>
                </div>
                <div className="up-row up-rule-top">
                  <span>Order status</span>
                  <b>{order.status}</b>
                </div>
              </section>
            </aside>
            {t ? (
              closed ? (
                <p role="status">
                  Payment window closed. Please wait for an update.
                </p>
              ) : (
                <TransferState key={t.revision} t={t} reload={load} />
              )
            ) : (
              <section className="up-card up-center">
                <h2>Cash on delivery</h2>
                <p>Payment status · {order.payment_status}</p>
                <Link to="/marketplace/orders">My orders →</Link>
              </section>
            )}
          </div>
        </>
      )}
    </Page>
  );
}
