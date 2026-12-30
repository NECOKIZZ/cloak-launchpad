/**
 * The frame every screen sits in: top bar (search, network, private balance, wallet), the left rail, a thin notice
 * line and the status bar. Layout after the launchpad aggregators people already know; Cloak's own colours and type.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { isAddress } from "viem";
import { HYPE } from "@cloak-launchpad/trade";
import { useSession } from "../lib/session";
import { go, nav } from "../lib/route";
import { amt, num, short, usd } from "../lib/fmt";
import { montraStats } from "../lib/tokens";
import { useHypeUsd } from "../lib/tokenui";
import { Icon } from "./icons";

const REPO = "https://github.com/NECOKIZZ/cloak-launchpad";
const NAV = [
  { href: "/", label: "Explore", icon: Icon.explore },
  { href: "/launch", label: "Launch", icon: Icon.rocket },
  { href: "/portfolio", label: "Portfolio", icon: Icon.wallet },
];

function useTheme(): [string, () => void] {
  const [t, setT] = useState(() => document.documentElement.dataset.theme ?? "dark");
  useEffect(() => {
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem("clp.theme", t);
    } catch {}
  }, [t]);
  return [t, () => setT((x) => (x === "dark" ? "light" : "dark"))];
}

export function Logo() {
  return (
    <a href="/" onClick={nav} className="logo" aria-label="Cloak Launchpad, home">
      <img src="/cloak-mark-light.svg" className="mark only-dark" alt="" width={28} height={28} />
      <img src="/cloak-mark.svg" className="mark only-light" alt="" width={28} height={28} />
      <span className="word">
        Cloak<span className="sub">Launchpad</span>
      </span>
    </a>
  );
}

function Search() {
  const [v, setV] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = v.trim();
    if (!q) return;
    if (isAddress(q)) go(`/token/${q}`);
    else go(`/?q=${encodeURIComponent(q)}`);
    setV("");
    ref.current?.blur();
  };
  return (
    <form className="search" onSubmit={submit} role="search">
      <Icon.search size={16} />
      <input ref={ref} value={v} onChange={(e) => setV(e.target.value)} placeholder="Search tokens or paste an address" aria-label="Search tokens" />
      <kbd>/</kbd>
    </form>
  );
}

function WalletButton() {
  const s = useSession();
  const [open, setOpen] = useState(false);
  if (!s.p)
    return (
      <button className="btn primary" onClick={s.connect} disabled={s.busy}>
        <Icon.lock size={16} />
        <span className="label">{s.busy ? "Opening…" : "Go private"}</span>
      </button>
    );
  const hype = s.priv ? s.privOf(HYPE) : null;
  return (
    <div className="menu-wrap">
      <button className="btn wallet-btn" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="dot" />
        <span>{hype === null ? "…" : `${amt(hype, 18, 3)} HYPE`}</span>
        <span className="addr">{short(s.p.address)}</span>
      </button>
      {open && (
        <div className="menu" onMouseLeave={() => setOpen(false)}>
          <div className="menu-head">
            <div className="muted small">Wallet</div>
            <div className="mono">{short(s.p.address)}</div>
          </div>
          <a href="/portfolio" onClick={(e) => (nav(e), setOpen(false))}>
            Portfolio and balances
          </a>
          <button onClick={() => (s.disconnect(), setOpen(false))}>Lock and disconnect</button>
        </div>
      )}
    </div>
  );
}

function Toast() {
  const s = useSession();
  if (!s.status && !s.error) return null;
  return (
    <div className={`toast${s.error ? " bad" : ""}${s.busy ? " busy" : ""}`} role="status" aria-live="polite">
      {s.busy && <span className="spin" />}
      <span>{s.error || s.status}</span>
      {!s.busy && (
        <button className="x" onClick={s.clearNote} aria-label="Dismiss">
          <Icon.x size={14} />
        </button>
      )}
    </div>
  );
}

function FirstVisit() {
  const s = useSession();
  if (!s.firstVisit) return null;
  return (
    <div className="modal-back">
      <div className="modal card" role="dialog" aria-modal aria-labelledby="fv-h">
        <div className="pill seal">Before your first trade</div>
        <h3 id="fv-h">Your trading account is private from your wallet, not from itself.</h3>
        <ul className="ticks">
          <li>Funds come from your private balance in standard pieces, so no one can tie them to your wallet.</li>
          <li>Every trade comes from one trading account. Its trades can be linked to each other, never to you.</li>
          <li>Start a fresh account whenever you like. After about ten trades we'll suggest one.</li>
          <li>The account is made from your keys: any device you sign in on sees the same one.</li>
        </ul>
        <button className="btn primary wide" onClick={s.okFirstVisit}>
          Got it
        </button>
      </div>
    </div>
  );
}

function StatusBar() {
  const hype = useHypeUsd();
  const [stats, setStats] = useState<Awaited<ReturnType<typeof montraStats>>>(null);
  useEffect(() => {
    let live = true;
    const get = () => montraStats().then((x) => live && setStats(x));
    get();
    const t = setInterval(get, 60_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  return (
    <footer className="statusbar">
      <span className="live">
        <span className="blip" />
        Live
      </span>
      <span className="pads">
        <span className="padmark montra">M</span>
        <span className="padmark ascend">A</span>
        2 launchpads
      </span>
      {stats && (
        <>
          <span className="hide-sm">{num(stats.launched24h)} launched today</span>
          <span className="hide-sm">24h vol {usd(stats.volume24hUsd)}</span>
        </>
      )}
      <span className="grow" />
      <a href={REPO} target="_blank" rel="noreferrer" className="hide-sm">
        <Icon.github size={14} /> Source
      </a>
      <a href={`${REPO}/tree/main/docs`} target="_blank" rel="noreferrer" className="hide-sm">
        <Icon.doc size={14} /> Docs
      </a>
      <span className="price">HYPE {hype ? `$${hype.toFixed(2)}` : "—"}</span>
    </footer>
  );
}

export function Shell({ path, children }: { path: string; children: ReactNode }) {
  const [theme, flip] = useTheme();
  const [slim, setSlim] = useState(false);
  const active = (h: string) => (h === "/" ? path === "/" || path.startsWith("/token") : path.startsWith(h));
  return (
    <div className={`app${slim ? " slim" : ""}`}>
      <header className="topbar">
        <Logo />
        <Search />
        <div className="grow" />
        <span className="chain hide-sm">
          <span className="chain-dot" />
          Elysium
        </span>
        <button className="icon-btn" onClick={flip} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}>
          {theme === "dark" ? <Icon.sun size={16} /> : <Icon.moon size={16} />}
        </button>
        <WalletButton />
      </header>
      <aside className="rail">
        <nav>
          {NAV.map((n) => (
            <a key={n.href} href={n.href} onClick={nav} className={active(n.href) ? "on" : ""} aria-current={active(n.href) ? "page" : undefined}>
              <n.icon />
              <span>{n.label}</span>
            </a>
          ))}
        </nav>
        <div className="rail-note">
          <Icon.shield size={16} />
          <span>
            Every launch and trade here goes through Cloak's private balance. <b>Your wallet never appears on chain.</b>
          </span>
        </div>
        <button className="rail-collapse" onClick={() => setSlim(!slim)}>
          <Icon.collapse />
          <span>{slim ? "Expand" : "Collapse"}</span>
        </button>
      </aside>
      <div className="notice-line">
        <Icon.eyeOff size={14} />
        No fee from us on launches or trades. Montra and Ascend charge their own, as on their sites.
      </div>
      <main className="main">{children}</main>
      <nav className="tabbar">
        {NAV.map((n) => (
          <a key={n.href} href={n.href} onClick={nav} className={active(n.href) ? "on" : ""}>
            <n.icon />
            <span>{n.label}</span>
          </a>
        ))}
      </nav>
      <StatusBar />
      <Toast />
      <FirstVisit />
    </div>
  );
}
