/**
 * What a see-through window lets through: a sample desktop with a window on it, so that there is something to blur.
 * `filter` blurs it, and `tint` is the color of macOS's glass.
 */
export function PreviewBackdrop({ filter, tint }: { filter: string | null; tint: string | null }) {
  return (
    <div aria-hidden="true" data-preview-backdrop className="absolute inset-0 -z-10 overflow-hidden">
      {/* It goes on past the window, or a blur would fade at the edges. `backdrop-filter` leaves some of it sharp there. */}
      <svg
        viewBox="0 0 400 420"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 size-full overflow-visible"
        style={{ filter: filter ?? undefined }}
      >
        <defs>
          <linearGradient id="preview-desktop" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="400" y2="420">
            <stop offset="0" stopColor="#1f6f8b" />
            <stop offset="0.5" stopColor="#5b7fb5" />
            <stop offset="1" stopColor="#c98a6b" />
          </linearGradient>
        </defs>
        <rect x="-800" y="-800" width="2000" height="2020" fill="url(#preview-desktop)" />
        <circle cx="330" cy="80" r="90" fill="#e9c27a" />
        <circle cx="40" cy="380" r="120" fill="#2f4f7f" />
        <rect x="90" y="120" width="230" height="190" rx="10" fill="#f4f1ea" />
        <rect x="90" y="120" width="230" height="26" rx="10" fill="#d9d4c8" />
        {[96, 150, 118, 170, 84, 140, 62].map((width, index) => (
          <rect key={width} x="108" y={164 + index * 19} width={width} height="7" rx="3.5" fill="#5a6472" />
        ))}
      </svg>
      {tint && <div className="absolute inset-0" style={{ backgroundColor: tint }} />}
    </div>
  );
}
