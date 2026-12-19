import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import {
  payment,
  money,
  message,
  labels,
  dateLabel,
  type Summary,
} from "./api";
import { Page, ErrorNote, Loading, SignIn } from "./Common";
export default function MyOrders() {
  const [orders, setOrders] = useState<Summary[] | null>(null);
  const [authenticated, setAuthenticated] = useState(true);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    let live = true;
    async function load() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        if (live) setAuthenticated(false);
        return;
      }
      const list = await payment("orders", { offset });
      if (live) {
        setOrders(list);
        setError("");
      }
    }
    load().catch((e) => {
      if (live) setError(message(e));
    });
    return () => {
      live = false;
    };
  }, [offset]);
  return (
    <Page title="My orders" back="/marketplace/account" label="My account">
      <ErrorNote error={error} />
      {!authenticated ? (
        <SignIn next="/marketplace/orders" />
      ) : !orders && !error ? (
        <Loading />
      ) : (
        <>
          <div className="up-stack">
            {orders?.map((o) => (
              <Link
                key={o.id}
                to={"/marketplace/orders/" + o.id}
                className="up-card up-entry"
              >
                <div className="up-row">
                  <strong>{o.order_number}</strong>
                  <b>{money(o.total)}</b>
                </div>
                <div className="up-row">
                  <small>{dateLabel(o.created_at)}</small>
                  <span className={"up-pill " + o.state}>
                    {o.state
                      ? labels[o.state]
                      : o.payment_method === "cod"
                        ? "Cash on delivery"
                        : o.payment_status}
                  </span>
                </div>
                <div className="up-row">
                  <p>Order {o.status}</p>
                  <span>
                    {o.state === "pending"
                      ? "Continue payment"
                      : o.state === "correction"
                        ? "Update details"
                        : "View order"}{" "}
                    →
                  </span>
                </div>
              </Link>
            ))}
            {orders?.length === 0 && (
              <div className="up-card">
                {offset
                  ? "No older orders."
                  : "You haven’t placed an order yet."}
                <Link to="/marketplace/shop">Browse products →</Link>
              </div>
            )}
          </div>
          <div className="up-row">
            {offset > 0 && (
              <button onClick={() => setOffset(offset - 30)}>Newer</button>
            )}
            {orders?.length === 30 && (
              <button onClick={() => setOffset(offset + 30)}>Older</button>
            )}
          </div>
        </>
      )}
    </Page>
  );
}
