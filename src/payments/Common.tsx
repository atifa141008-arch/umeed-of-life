import { Link } from "react-router-dom";
import type { ReactNode } from "react";

import type { Transfer } from "./api";
import "./payments.css";

export function Page({
  children,
  title,
  back = "/marketplace/orders",
  label = "My orders",
}: {
  children: ReactNode;
  title: string;
  back?: string;
  label?: string;
}) {
  return (
    <>
      <section className="u-pay">
        <div className="up-top">
          <Link to={back}>← {label}</Link>
          <span>Umeed Marketplace</span>
        </div>
        <h1>{title}</h1>
        {children}
      </section>
    </>
  );
}
export function ErrorNote({ error }: { error: string }) {
  return error ? (
    <div role="alert" className="up-alert">
      {error}
    </div>
  ) : null;
}
export function Loading() {
  return (
    <div className="up-card up-row" role="status">
      <span className="up-spinner" />
      Loading…
    </div>
  );
}
export function SignIn({ next }: { next: string }) {
  return (
    <section className="up-card">
      <h2>Sign in to continue</h2>
      <p>Use your Umeed Marketplace buyer account to access your orders.</p>
      <Link to="/marketplace/login" state={{ from: next }} className="up-btn">
        Sign in →
      </Link>
    </section>
  );
}
export function Steps({ step }: { step: number }) {
  return (
    <ol className="up-steps">
      {["Checkout", "Payment", "Review", "Confirmed"].map((name, i) => (
        <li
          key={name}
          className={i <= step ? "active" : ""}
          aria-current={i === step ? "step" : undefined}
        >
          <span>{i < step ? "✓" : i + 1}</span>
          {name}
        </li>
      ))}
    </ol>
  );
}
export function Sender({ previous }: { previous?: Transfer }) {
  return (
    <div className="up-fields">
      <label className="up-full">
        Sender’s account title
        <input
          name="holder"
          autoComplete="off"
          defaultValue={previous?.sender}
          required
          minLength={2}
          maxLength={90}
          placeholder="Name on the sending account"
        />
      </label>
      <label>
        Sending bank or wallet
        <input
          name="bank"
          list="up-institutions"
          defaultValue={previous?.bank}
          required
          minLength={2}
          maxLength={50}
          placeholder="Bank or wallet name"
        />
      </label>
      <label>
        Last 4 digits
        <input
          name="last4"
          required
          pattern="[0-9]{4}"
          defaultValue={previous?.last4}
          inputMode="numeric"
          maxLength={4}
          placeholder="0000"
          autoComplete="off"
        />
      </label>
      <Banks />
    </div>
  );
}
export function Banks() {
  return (
    <datalist id="up-institutions">
      {[
        "JazzCash",
        "Easypaisa",
        "Meezan Bank",
        "HBL",
        "UBL",
        "Bank Alfalah",
        "Allied Bank",
        "MCB Bank",
        "BankIslami",
      ].map((name) => (
        <option key={name} value={name} />
      ))}
    </datalist>
  );
}
export function BankIcon({ name }: { name: string }) {
  const wallet = name.toLowerCase();
  return (
    <span
      aria-hidden="true"
      className={
        "up-bank " +
        (wallet === "jazzcash"
          ? "up-jazz"
          : wallet === "easypaisa"
            ? "up-easy"
            : "")
      }
    >
      {wallet === "jazzcash" ? (
        "JC"
      ) : wallet === "easypaisa" ? (
        "ep"
      ) : (
        <svg
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          width="23"
          height="23"
          viewBox="0 0 24 24"
        >
          <path d="m3 8 9-5 9 5v1H3zM6 12v6m6-6v6m6-6v6M3 21h18" />
        </svg>
      )}
    </span>
  );
}
export function ImageInput({ label, name }: { label: string; name: string }) {
  return (
    <label className="up-upload">
      {label}
      <input name={name} type="file" accept="image/png,image/jpeg,image/webp" />
      <small>PNG, JPG or WebP · up to 10 MB</small>
    </label>
  );
}
export function Glyph({ verified }: { verified: boolean }) {
  return (
    <span
      className={"up-symbol" + (verified ? " verified" : "")}
      aria-hidden="true"
    >
      <svg
        width="38"
        height="38"
        viewBox="0 0 24 24"
        stroke="currentColor"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {verified ? (
          <path d="m4 12 5 5L20 6" />
        ) : (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </>
        )}
      </svg>
    </span>
  );
}
