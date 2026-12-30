/** Line icons, 20px, drawn with currentColor. */
const I = (d: string, extra?: JSX.Element) => (p: { size?: number }) => (
  <svg width={p.size ?? 18} height={p.size ?? 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
    {extra}
  </svg>
);
export const Icon = {
  explore: I("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />),
  rocket: I("M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.8-.9.8-2.3 0-3.1a2.2 2.2 0 0 0-3 .1Z", <path d="M12 15 9 12a22 22 0 0 1 2-4 12.9 12.9 0 0 1 11-6c0 2.7-.8 7.5-6 11a22 22 0 0 1-4 2Zm-3-3H4s.6-3 2-4c1.6-1 5 0 5 0m1 9v5s3-.6 4-2c1-1.6 0-5 0-5" />),
  wallet: I("M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v3h-4a2 2 0 0 0 0 4h4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5"),
  search: I("m21 21-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z"),
  shield: I("M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z", <path d="m9 12 2 2 4-4" />),
  lock: I("M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z"),
  eyeOff: I("M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 10 8 10 8a13.2 13.2 0 0 1-1.7 2.7M6.6 6.6A13.5 13.5 0 0 0 2 12s3 8 10 8a9.7 9.7 0 0 0 5.4-1.6M2 2l20 20M14.1 14.1a3 3 0 1 1-4.2-4.2"),
  pulse: I("M22 12h-4l-3 9L9 3l-3 9H2"),
  doc: I("M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", <path d="M14 2v6h6M8 13h8M8 17h5" />),
  github: I("M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.1-1.3-.3-2.5-1-3.5.3-1.2.3-2.4 0-3.5 0 0-1 0-3 1.5a10.6 10.6 0 0 0-6 0C8 2 7 2 7 2c-.3 1.1-.3 2.3 0 3.5A5.4 5.4 0 0 0 6 9c0 3.5 3 5.5 6 5.5-.4.5-.8 1-.9 1.6-.2.6-.2 1.3-.1 1.9v4M9 18c-4.5 2-5-2-7-2"),
  arrowDown: I("M12 5v14m-6-6 6 6 6-6"),
  external: I("M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"),
  copy: I("M8 8h12v12H8z", <path d="M16 8V4H4v12h4" />),
  collapse: I("M3 3h18v18H3zM9 3v18"),
  sun: I("M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z", <path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" />),
  moon: I("M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"),
  check: I("M20 6 9 17l-5-5"),
  x: I("M18 6 6 18M6 6l12 12"),
  plus: I("M12 5v14M5 12h14"),
  refresh: I("M21 12a9 9 0 0 1-15.5 6.2L3 16m0 5v-5h5M3 12a9 9 0 0 1 15.5-6.2L21 8m0-5v5h-5"),
};
