import { Link, useNavigate } from "react-router-dom";
import { useEffect, useState, type FormEvent } from "react";
import { useCart, readCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import {
  BankIcon,
  ErrorNote,
  Loading,
  Page,
  Sender,
  SignIn,
  Steps,
} from "./Common";
import {
  catalogue,
  message,
  money,
  payment,
  type Account,
  type Catalogue,
  type Line,
} from "./api";

const provinces = [
  "Punjab",
  "Sindh",
  "Khyber Pakhtunkhwa",
  "Balochistan",
  "Islamabad",
  "Gilgit Baltistan",
  "Azad Jammu and Kashmir",
];

export default function Checkout({ cart = false }: { cart?: boolean }) {
  const { lines, setOption, setQty, remove, clear } = useCart();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const user = profile?.id;
  const items: Line[] = lines.map((l) => ({
    productId: l.id,
    quantity: l.qty,
    variant: l.variant,
  }));
  const ids = lines.map((l) => l.id).join(",");
  const [data, setData] = useState<Catalogue | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selected, setSelected] = useState("");
  const [service, setService] = useState<"standard" | "express">("standard");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function start() {
      const [result, methods] = await Promise.all([
        catalogue(ids ? ids.split(",") : []),
        !cart && ids ? payment("accounts") : Promise.resolve([] as Account[]),
      ]);
      if (!active) return;
      setAccounts(methods);
      setSelected((current) =>
        current === "cod" || methods.some((m) => m.id === current)
          ? current
          : (methods[0]?.id ?? "cod"),
      );
      setData(result);
    }
    start().catch((e) => {
      if (active) setError(message(e));
    });
    return () => {
      active = false;
    };
  }, [cart, ids, user]);
  function change(line: Line, patch: Partial<Line>) {
    setError("");
    if (patch.variant) setOption(line.productId, patch.variant);
    else if (patch.quantity === 0) remove(line.productId);
    else if (patch.quantity) setQty(line.productId, patch.quantity);
  }
  const rows = items.map((item) => {
    const product = data?.products.find((p) => p.id === item.productId);
    const option = product?.options.find((v) => v.id === item.variant);
    const max = Math.min(50, product?.stock_quantity ?? 0, option?.stock ?? 50);
    const invalid =
      !product || item.quantity > max || (!!product.options.length && !option);
    return {
      item,
      product,
      option,
      max,
      invalid,
      total:
        (Math.round((option?.price ?? product?.price ?? 0) * 100) *
          item.quantity) /
        100,
    };
  });
  const vendorCount = new Set(
    rows.map((r) => r.product?.vendor_id).filter(Boolean),
  ).size;
  const subtotal =
    rows.reduce((s, r) => s + Math.round(r.total * 100), 0) / 100;
  const fee = (data?.[service] ?? 0) * vendorCount;
  const total = Math.round((subtotal + fee) * 100) / 100;
  const unavailable =
    rows.some((r) => r.invalid) ||
    (service === "express" &&
      (data?.express == null ||
        !rows.every((r) => r.product?.delivery_methods?.includes("express"))));
  const account = accounts.find((a) => a.id === selected);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (cart || unavailable || busy || !user || !items.length) return;
    const fields = new FormData(e.currentTarget);
    const value = (k: string) => String(fields.get(k) ?? "").trim();
    setBusy(true);
    setError("");
    try {
      if (JSON.stringify(lines) !== JSON.stringify(readCart()))
        throw new Error("Your cart changed. Refresh to check your order.");
      const op = account ? "checkout" : "cod";
      const body = {
        items: rows.map(({ item, option }) => ({
          id: item.productId,
          qty: item.quantity,
          variant_id: option?.id,
        })),
        ship: {
          name: value("name"),
          phone: value("phone"),
          address: value("address"),
          city: value("city"),
          province: value("province"),
          district: value("district").toLowerCase(),
          delivery_method: service,
          notes: value("notes"),
        },
        account: account?.id,
        account_revision: account?.revision,
        holder: value("holder"),
        bank: value("bank"),
        last4: value("last4"),
        total,
      };
      // Persist only a fingerprint and a random request ID, never the sender's form.
      const hash = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(body)),
      );
      const fingerprint =
        "uol-request-" +
        user +
        "-" +
        Array.from(new Uint8Array(hash)).join("-");
      const key = sessionStorage.getItem(fingerprint) ?? crypto.randomUUID();
      sessionStorage.setItem(fingerprint, key);
      const id = await payment(op, { ...body, key });
      if (!id) throw new Error("Check My orders before trying again.");
      if (JSON.stringify(lines) === JSON.stringify(readCart())) clear();
      sessionStorage.removeItem(fingerprint);
      navigate("/marketplace/orders/" + id, { replace: true });
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }
  const summary = (
    <aside className="up-card up-summary">
      <h2>Order summary</h2>
      {rows.map(({ item, product, option, invalid, max, total }) => (
        <div key={item.productId} className="up-line">
          <div className="up-row">
            {(option?.image || product?.image_url) && (
              <img
                width={60}
                height={60}
                className="up-thumb"
                src={option?.image || product?.image_url || ""}
                alt=""
              />
            )}
            <div className="up-grow">
              {product ? (
                <Link to={"/marketplace/product/" + product.slug}>
                  <strong>{product.name}</strong>
                </Link>
              ) : (
                <strong>Item unavailable</strong>
              )}
              <small>{product?.vendor_name}</small>
            </div>
            <b>{money(total)}</b>
          </div>
          {product?.options.length ? (
            <label>
              Option
              <select
                value={option?.id || ""}
                disabled={busy}
                onChange={(e) =>
                  change(item, { variant: e.target.value, quantity: 1 })
                }
              >
                <option value="" disabled>
                  Choose an option
                </option>
                {product.options.map((v) => (
                  <option key={v.id} disabled={!v.stock} value={v.id}>
                    {v.name} · {money(v.price)}
                    {!v.stock ? " (sold out)" : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="up-row">
            <div className="up-count">
              <button
                disabled={busy || item.quantity <= 1}
                type="button"
                aria-label="Decrease quantity"
                onClick={() => change(item, { quantity: item.quantity - 1 })}
              >
                −
              </button>
              <b>{item.quantity}</b>
              <button
                disabled={busy || item.quantity >= max}
                type="button"
                aria-label="Increase quantity"
                onClick={() => change(item, { quantity: item.quantity + 1 })}
              >
                +
              </button>
            </div>
            <button
              disabled={busy}
              className="up-link"
              type="button"
              onClick={() => change(item, { quantity: 0 })}
            >
              Remove
            </button>
          </div>
          {invalid && (
            <small className="up-warn">
              {item.quantity > max
                ? "Reduce quantity or remove this item."
                : "Choose an available option."}
            </small>
          )}
        </div>
      ))}
      <div className="up-row">
        <span>Subtotal</span>
        <b>{money(subtotal)}</b>
      </div>
      <div className="up-row">
        <span>
          Delivery · {vendorCount} {vendorCount === 1 ? "store" : "stores"}
        </span>
        <b>{money(fee)}</b>
      </div>
      <div className="up-row up-total">
        <strong>Total</strong>
        <strong>{money(total)}</strong>
      </div>
      {cart && (
        <Link
          className="up-btn"
          aria-disabled={unavailable}
          to={unavailable ? "/marketplace/cart" : "/marketplace/checkout"}
        >
          Continue to checkout →
        </Link>
      )}
    </aside>
  );
  return (
    <Page
      title={cart ? "Your cart" : "Checkout"}
      label={cart ? "Shop" : "Your cart"}
      back={cart ? "/marketplace/shop" : "/marketplace/cart"}
    >
      {!cart && <Steps step={0} />}
      {!data ? (
        <>{error ? <ErrorNote error={error} /> : <Loading />}</>
      ) : !items.length ? (
        <section className="up-card">
          <h2>Your cart is empty</h2>
          <Link to="/marketplace/shop" className="up-btn">
            Browse products →
          </Link>
          <Link to="/marketplace/orders">My orders</Link>
        </section>
      ) : cart ? (
        <div className="up-narrow">
          {summary}
          <ErrorNote error={error} />
        </div>
      ) : !user ? (
        <SignIn next="/marketplace/checkout" />
      ) : (
        <form className="up-columns up-checkout" onSubmit={submit}>
          <div className="up-stack">
            <section className="up-card">
              <h2>Delivery address</h2>
              <div className="up-fields">
                <label>
                  Full name
                  <input
                    required
                    name="name"
                    defaultValue={profile?.full_name ?? ""}
                    autoComplete="name"
                    maxLength={90}
                  />
                </label>
                <label>
                  Mobile number
                  <input
                    required
                    name="phone"
                    defaultValue={profile?.phone ?? ""}
                    autoComplete="tel"
                    type="tel"
                    placeholder="03XX XXXXXXX"
                    pattern="(03|\+923)[0-9]{2} ?[0-9]{7}"
                    maxLength={14}
                  />
                </label>
                <label className="up-full">
                  Street address
                  <input
                    required
                    name="address"
                    defaultValue={profile?.address ?? ""}
                    autoComplete="street-address"
                    maxLength={250}
                  />
                </label>
                <label>
                  Province / territory
                  <select name="province" required defaultValue="">
                    <option disabled value="">
                      Select province
                    </option>
                    {provinces.map((p) => (
                      <option
                        key={p}
                        value={p.toLowerCase().replace(/ /g, "-")}
                      >
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  District
                  <input
                    required
                    name="district"
                    maxLength={65}
                    placeholder="e.g. Hyderabad"
                  />
                </label>
                <label>
                  City or town
                  <input
                    required
                    name="city"
                    defaultValue={profile?.city ?? ""}
                    autoComplete="address-level2"
                    maxLength={65}
                  />
                </label>
                <label>
                  Delivery service
                  <select
                    value={service}
                    onChange={(e) =>
                      setService(
                        e.target.value === "express" ? "express" : "standard",
                      )
                    }
                  >
                    <option value="standard">Standard</option>
                    {data.express != null &&
                      data.express >= 0 &&
                      rows.every((r) =>
                        r.product?.delivery_methods?.includes("express"),
                      ) && <option value="express">Express</option>}
                  </select>
                </label>
                <label className="up-full">
                  Delivery notes (optional)
                  <input name="notes" maxLength={350} />
                </label>
              </div>
            </section>
            <section className="up-card">
              <h2>How would you like to pay?</h2>
              {accounts.map((a) => (
                <label key={a.id} className="up-choice">
                  <input
                    type="radio"
                    name="destination"
                    checked={a.id === selected}
                    onChange={() => setSelected(a.id)}
                  />
                  <BankIcon name={a.bank} />
                  <span className="up-grow">
                    {a.bank} · •••• {a.number}
                    <small>
                      {a.holder}
                      {a.has_qr ? " · QR available" : ""}
                    </small>
                  </span>
                </label>
              ))}
              <label className="up-choice">
                <input
                  type="radio"
                  name="destination"
                  checked={selected === "cod"}
                  onChange={() => setSelected("cod")}
                />
                Cash on delivery
              </label>
              {!accounts.length && (
                <small>Online transfers are currently unavailable.</small>
              )}
              {account && (
                <div className="up-stack up-enter">
                  <h3>Paying from</h3>
                  <Sender />
                  <p>
                    Use these sender details for the transfer. You’ll see the
                    receiving account after checkout. Umeed will check the
                    credit before confirming your order.
                  </p>
                </div>
              )}
            </section>
            <ErrorNote error={error} />
            <button disabled={busy || unavailable} className="up-btn">
              {busy
                ? "Creating your order…"
                : account
                  ? "Continue to payment"
                  : "Place COD order"}{" "}
              · {money(total)} →
            </button>
            <Link to="/marketplace/orders">View my orders</Link>
          </div>
          {summary}
        </form>
      )}
    </Page>
  );
}
