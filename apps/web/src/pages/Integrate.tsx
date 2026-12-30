/**
 * For launchpads and aggregators. A launchpad asks to be listed through a prefilled public GitHub issue: no server of
 * ours collects anything, and the request is open for anyone to read. Aggregators get the SDK in three sizes.
 */
import { useState } from "react";
import { Icon } from "../components/icons";

const REPO = "https://github.com/NECOKIZZ/cloak-launchpad";

/** GitHub fills an issue form's fields from query parameters named after the fields' ids. */
function issueUrl(template: string, title: string, fields: Record<string, string>) {
  const q = new URLSearchParams({ template, title });
  for (const [k, v] of Object.entries(fields)) if (v.trim()) q.set(k, v.trim());
  return `${REPO}/issues/new?${q}`;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="field-top">
        <span>{label}</span>
        {hint && <span className="muted small">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function ListingForm() {
  const [f, setF] = useState({ name: "", website: "", contracts: "", pairings: "", want: "Private launching and private trading", contact: "", notes: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const ready = f.name.trim() && f.website.trim() && f.contracts.trim();
  return (
    <section className="card block">
      <h3>List your launchpad</h3>
      <p className="muted">
        Let your creators launch without showing their wallet, and let anyone trade your tokens privately. We look at your contracts, build an adapter
        and test it on a fork before anything goes live.
      </p>
      <div className="form-two">
        <Field label="Launchpad">
          <input className="input" value={f.name} onChange={set("name")} placeholder="Name" />
        </Field>
        <Field label="Website">
          <input className="input" value={f.website} onChange={set("website")} placeholder="https://" />
        </Field>
      </div>
      <Field label="Contracts" hint="factory, hook, fee holder">
        <textarea className="input" rows={3} value={f.contracts} onChange={set("contracts")} placeholder="0x…" />
      </Field>
      <div className="form-two">
        <Field label="Pairings" hint="HYPE, KNTQ or USDC">
          <input className="input" value={f.pairings} onChange={set("pairings")} placeholder="HYPE, USDC" />
        </Field>
        <Field label="You'd like">
          <select className="input" value={f.want} onChange={set("want")}>
            <option>Private launching and private trading</option>
            <option>Private trading only</option>
          </select>
        </Field>
      </div>
      <Field label="Public contact" hint="optional">
        <input className="input" value={f.contact} onChange={set("contact")} placeholder="@handle" />
      </Field>
      <Field label="Anything else" hint="optional">
        <textarea className="input" rows={2} value={f.notes} onChange={set("notes")} />
      </Field>
      <div className="row-end">
        <span className="muted small">Opens a public request on GitHub. Don't include anything private.</span>
        <a
          className={`btn primary${ready ? "" : " off"}`}
          aria-disabled={!ready}
          href={ready ? issueUrl("launchpad-listing.yml", `Listing: ${f.name.trim()}`, { ...f, chain: "Elysium (99901)" }) : undefined}
          target="_blank"
          rel="noreferrer"
        >
          Request listing <Icon.external size={14} />
        </a>
      </div>
    </section>
  );
}

const SNIPPET = `import { privateSupportMany, tradeLink, connect } from "@cloak-launchpad/sdk";

// mark tokens that trade privately (read-only)
const marks = await privateSupportMany(publicClient, tokens);

// or link out
tradeLink(CLOAKPAD_SITE, token);

// or trade inside your app: one signature, no gas
const pad = await connect({ wallet, publicClient });
await pad.buy(token, { amount, slippageBps: 300 });`;

export function Integrate() {
  return (
    <div className="integrate">
      <h1>Integrate</h1>
      <p className="muted lede">Bring private launching and trading to your launchpad or aggregator.</p>
      <ListingForm />
      <section className="card block">
        <h3>For aggregators</h3>
        <p className="muted">Three ways in, from a link to full private trading in your own app. Users keep the same account on Cloakpad and on your site.</p>
        <div className="tiers">
          <div>
            <b>Link</b>
            <span className="muted small">Send users to the token's private trade page.</span>
          </div>
          <div>
            <b>Mark</b>
            <span className="muted small">Show which tokens trade privately. Read-only, no wallet.</span>
          </div>
          <div>
            <b>Trade</b>
            <span className="muted small">Private buys and sells inside your app.</span>
          </div>
        </div>
        <pre className="code">{SNIPPET}</pre>
        <div className="row-end">
          <a className="btn" href={`${REPO}/blob/main/docs/SDK.md`} target="_blank" rel="noreferrer">
            <Icon.doc size={14} /> SDK guide
          </a>
          <a className="btn" href={issueUrl("aggregator.yml", "Aggregator: ", {})} target="_blank" rel="noreferrer">
            Tell us you're integrating <Icon.external size={14} />
          </a>
        </div>
      </section>
    </div>
  );
}
