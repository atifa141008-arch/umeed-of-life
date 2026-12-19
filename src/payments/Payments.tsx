import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { payment, message } from "./api";
import { ErrorNote, Loading } from "./Common";
import ReceivingAccounts from "./ReceivingAccounts";
import ReviewQueue from "./ReviewQueue";

export default function Payments() {
  const [ceo, setCEO] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [accounts, setAccounts] = useState(false);
  useEffect(() => {
    let active = true;
    async function access() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Sign in with your management account.");
      const role = await payment("access");
      if (!role.reviewer)
        throw new Error(
          "This page is for the CEO and authorized Finance managers.",
        );
      if (active) setCEO(role.ceo);
    }
    access().catch((e) => {
      if (active) setError(message(e));
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setCEO(null);
        setError("Sign in with your management account.");
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);
  return (
    <section className="u-pay up-manage">
      <div className="up-top">
        <span>Umeed Marketplace</span>
        {ceo !== null && (
          <span className="up-pill">{ceo ? "CEO" : "Finance"}</span>
        )}
      </div>
      <h1>Marketplace payments</h1>
      {error ? (
        <>
          <ErrorNote error={error} />
          <Link to="/management/login">Management login →</Link>
        </>
      ) : ceo === null ? (
        <Loading />
      ) : (
        <>
          {ceo && (
            <div className="up-tabs">
              <button
                aria-pressed={!accounts}
                onClick={() => setAccounts(false)}
              >
                Payment review
              </button>
              <button aria-pressed={accounts} onClick={() => setAccounts(true)}>
                Receiving accounts
              </button>
            </div>
          )}
          {ceo && accounts ? <ReceivingAccounts /> : <ReviewQueue />}
        </>
      )}
    </section>
  );
}
