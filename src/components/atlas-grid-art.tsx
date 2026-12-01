// Decorative architectural cartographic grid lines; purely visual.
export function AtlasGridArt({ className = "atlas-art" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 800 520"
      fill="none"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      {/* Coordinate meridians and parallels */}
      <g stroke="currentColor" strokeWidth="1" opacity="0.55">
        <line x1="120" y1="0" x2="120" y2="520" />
        <line x1="280" y1="0" x2="280" y2="520" />
        <line x1="440" y1="0" x2="440" y2="520" />
        <line x1="600" y1="0" x2="600" y2="520" />
        <line x1="760" y1="0" x2="760" y2="520" />
        <line x1="0" y1="100" x2="800" y2="100" />
        <line x1="0" y1="240" x2="800" y2="240" />
        <line x1="0" y1="380" x2="800" y2="380" />
      </g>

      {/* Concentric survey & compass arcs */}
      <g stroke="currentColor" strokeWidth="1.2">
        <circle cx="580" cy="220" r="96" />
        <circle cx="580" cy="220" r="168" strokeDasharray="4 6" />
        <circle cx="580" cy="220" r="244" />
        <circle cx="580" cy="220" r="326" opacity="0.65" />
      </g>

      {/* Elevation ridge vector & crosshair ticks */}
      <g stroke="currentColor" strokeWidth="1.25">
        <path d="M220 350 L365 215 L455 275 L580 140 L710 265" opacity="0.8" />
        <path d="M572 220 H588 M580 212 V228" />
        <path d="M274 240 H286 M280 234 V246" />
        <path d="M434 100 H446 M440 94 V106" />
        <path d="M594 380 H606 M600 374 V386" />
      </g>
    </svg>
  );
}
