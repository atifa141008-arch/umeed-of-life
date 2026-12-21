/** Keep the lettering and dots the same across browser and Android fonts. */
export default function MenuMark({ width = 32, className }: { width?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-menu-mark=""
      viewBox="0 0 64 40"
      width={width}
      height={width * 0.625}
      className={className}
    >
      <g fill="currentColor" stroke="none">
        <circle cx="7" cy="7.5" r="7" />
        <circle cx="32" cy="7.5" r="7" />
        <circle cx="57" cy="7.5" r="7" />
      </g>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="3.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 37.5 4.8 24 10 34 15.2 24 17 37.5 M30 24H22V37.5H30 M22 30.7H29 M35.5 37.5V24L46 37.5V24 M51 24V32.4C51 39.4 61 39.4 61 32.4V24"
      />
    </svg>
  )
}
