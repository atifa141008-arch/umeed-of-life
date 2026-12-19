import { useEffect, useState, type FormEvent } from "react";
import { payment, message, merchantQr, type Account } from "./api";
import { ErrorNote, Loading, BankIcon, Banks, ImageInput } from "./Common";

export default function ReceivingAccounts() {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [editing, setEditing] = useState<Account | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    payment("accounts")
      .then((list) => {
        if (active) setAccounts(list);
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    return () => {
      active = false;
    };
  }, [version]);
  function reset(account: Account | null = null) {
    setEditing(account);
    setError("");
    setNotice("");
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const file = data.get("qr") as File | null;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const qr = file?.size ? await merchantQr(file) : null;
      await payment("save", {
        id: editing?.id,
        revision: editing?.revision,
        bank: data.get("bank"),
        holder: data.get("holder"),
        number: data.get("number"),
        qr,
        remove_qr: data.has("remove"),
        enabled: data.has("enabled"),
      });
      reset();
      setNotice(
        data.has("enabled")
          ? "Account saved and visible at checkout."
          : "Account saved. Hidden from checkout.",
      );
      setVersion((n) => n + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function toggle(a: Account) {
    if (
      busy ||
      !confirm(
        (a.enabled ? "Hide" : "Enable") +
          " " +
          a.bank +
          " ending in " +
          a.number.slice(-4) +
          " for new orders?",
      )
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await payment("toggle", { id: a.id, revision: a.revision });
      if (editing?.id === a.id) reset();
      setNotice(
        a.enabled
          ? "Account hidden from new orders."
          : "Account enabled for new orders.",
      );
      setVersion((n) => n + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {notice && (
        <p role="status" className="up-hint">
          {notice}
        </p>
      )}
      <div className="up-columns">
        <div className="up-stack">
          <h2>Receiving accounts</h2>
          <p>
            Customers choose from enabled accounts. Existing orders keep their
            original payment details.
          </p>
          {!accounts && !error && <Loading />}
          {accounts?.length === 0 && (
            <div className="up-card">
              <h3>No accounts yet</h3>
              <p>Add a verified Umeed account to offer manual transfers.</p>
            </div>
          )}
          {accounts?.map((a) => (
            <section key={a.id} className="up-card">
              <div className="up-row">
                <BankIcon name={a.bank} />
                <h3 className="up-grow">{a.bank}</h3>
                <span className={"up-pill " + (a.enabled ? "paid" : "")}>
                  {a.enabled ? "Enabled" : "Hidden"}
                </span>
              </div>
              <div>
                <strong>{a.holder}</strong>
                <p>{a.number}</p>
                {a.has_qr && <small>QR attached</small>}
              </div>
              <div className="up-row">
                <button
                  className="up-link"
                  disabled={busy}
                  onClick={() => {
                    reset(a);
                    requestAnimationFrame(() =>
                      document
                        .getElementById("account-editor")
                        ?.scrollIntoView({ block: "start" }),
                    );
                  }}
                >
                  Edit
                </button>
                <button
                  className="up-link"
                  disabled={busy}
                  onClick={() => void toggle(a)}
                >
                  {a.enabled ? "Hide from checkout" : "Enable at checkout"}
                </button>
              </div>
            </section>
          ))}
        </div>
        <form
          id="account-editor"
          className="up-card"
          key={editing?.id ?? version}
          onSubmit={save}
        >
          <h2>
            {editing ? "Edit receiving account" : "Add receiving account"}
          </h2>
          <label>
            Bank or wallet
            <input
              list="up-institutions"
              name="bank"
              placeholder="JazzCash, Easypaisa or bank"
              required
              defaultValue={editing?.bank}
              minLength={2}
              maxLength={50}
            />
          </label>
          <Banks />
          <label>
            Account title
            <input
              required
              name="holder"
              defaultValue={editing?.holder}
              minLength={2}
              maxLength={90}
              placeholder="Title shown by the bank"
            />
          </label>
          <label>
            Wallet number, account number or IBAN
            <input
              required
              name="number"
              defaultValue={editing?.number}
              maxLength={36}
              autoComplete="off"
            />
          </label>
          <ImageInput label="Merchant QR (optional)" name="qr" />
          {editing?.has_qr && (
            <label className="up-choice">
              <input type="checkbox" name="remove" />
              Remove the saved QR
            </label>
          )}
          <small>
            Check the title, number and QR against Umeed’s account. Changing
            these details clears the previous QR.
          </small>
          <label className="up-choice">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={editing?.enabled}
            />
            Show at checkout
          </label>
          <ErrorNote error={error} />
          <button disabled={busy} className="up-btn">
            {busy ? "Saving…" : "Save account"}
          </button>
          {editing && (
            <button
              type="button"
              disabled={busy}
              className="up-link"
              onClick={() => reset()}
            >
              Cancel edit
            </button>
          )}
        </form>
      </div>
    </>
  );
}
