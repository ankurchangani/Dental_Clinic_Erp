import { cn } from '@/lib/utils'

/**
 * Brand tooth emblem using the Dashboard Clinical Teal primary tokens.
 */
export function DentalBrandMark({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm',
        className
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" fill="none" className="h-6 w-6">
        <path
          d="M16 6c-2.5 0-4.5 1-5.5 3-.8 1.6-.5 3.5.2 5.2.5 1.2 1 2.5 1 3.8v4c0 2.2 1.8 4 4 4h.6c2.2 0 4-1.8 4-4v-4c0-1.3.5-2.6 1-3.8.7-1.7 1-3.6.2-5.2C20.5 7 18.5 6 16 6z"
          fill="currentColor"
          fillOpacity="0.95"
        />
        <path
          d="M13 14.5c0-.3.2-.5.5-.5h5c.3 0 .5.2.5.5s-.2.5-.5.5h-5c-.3 0-.5-.2-.5-.5z"
          fill="hsl(var(--primary))"
        />
      </svg>
    </div>
  )
}

/**
 * Floating 3D-styled dental illustration with concentric orbital rings and a
 * soft Clinical Teal & Mint glow matching the Dashboard design system.
 */
export function DentalHeroVisual() {
  return (
    <div
      className="relative mx-auto flex h-64 w-64 items-center justify-center select-none"
      aria-hidden="true"
    >
      {/* Ambient Clinical Teal glow */}
      <div className="absolute inset-4 rounded-full bg-radial from-primary/20 via-pastel-mint/45 to-transparent blur-2xl animate-auth-glow dark:from-primary/25 dark:via-secondary/30" />

      {/* Outer orbital ring */}
      <svg
        viewBox="0 0 260 260"
        fill="none"
        className="absolute inset-0 h-full w-full animate-auth-orbit"
      >
        <circle
          cx="130"
          cy="130"
          r="116"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.22"
          strokeWidth="1"
          strokeDasharray="6 8"
        />
        <circle cx="130" cy="14" r="3.5" fill="hsl(var(--primary))" fillOpacity="0.7" />
        <circle cx="246" cy="130" r="2.5" fill="hsl(var(--primary))" fillOpacity="0.55" />
      </svg>

      {/* Inner orbital ring */}
      <svg
        viewBox="0 0 260 260"
        fill="none"
        className="absolute inset-0 h-full w-full animate-auth-orbit-reverse"
      >
        <circle
          cx="130"
          cy="130"
          r="86"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.28"
          strokeWidth="1"
          strokeDasharray="3 10"
        />
        <circle cx="52" cy="176" r="3" fill="hsl(var(--primary))" fillOpacity="0.6" />
      </svg>

      {/* Floating glassmorphic dental core */}
      <div className="relative flex h-36 w-36 items-center justify-center rounded-3xl border border-primary/20 bg-card/95 shadow-lg backdrop-blur-md animate-auth-float">
        <div className="absolute inset-0 rounded-3xl bg-linear-to-b from-pastel-mint/55 to-transparent dark:from-primary/15" />
        <svg
          viewBox="0 0 80 80"
          fill="none"
          className="relative h-22 w-22 drop-shadow-[0_8px_18px_hsl(var(--primary)/0.22)]"
        >
          <defs>
            <linearGradient
              id="dentalToothGrad"
              x1="20"
              y1="12"
              x2="60"
              y2="70"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="hsl(var(--card))" />
              <stop offset="55%" stopColor="hsl(var(--pastel-mint))" />
              <stop offset="100%" stopColor="hsl(var(--primary))" />
            </linearGradient>
            <linearGradient
              id="dentalToothHighlight"
              x1="26"
              y1="16"
              x2="40"
              y2="42"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* 3D Tooth Silhouette */}
          <path
            d="M40 13c-7.5 0-13.5 3.1-16.2 8.9-2.2 4.7-1.3 10.4.6 15.2 1.6 3.9 2.9 7.6 3.1 12.1l.4 9.2c.2 4.7 4 8.4 8.7 8.4 3.4 0 6.2-2.2 7.2-5.4l.7-2.4c.5-1.6 2.5-1.6 3 0l.7 2.4c1 3.2 3.8 5.4 7.2 5.4 4.7 0 8.5-3.7 8.7-8.4l.4-9.2c.2-4.5 1.5-8.2 3.1-12.1 1.9-4.8 2.8-10.5.6-15.2C53.5 16.1 47.5 13 40 13z"
            fill="url(#dentalToothGrad)"
            stroke="hsl(var(--primary))"
            strokeOpacity="0.45"
            strokeWidth="1.25"
          />

          {/* Subtle crown sheen */}
          <path
            d="M27.5 21.5c2.2-3.3 6.2-5 11-5.2"
            stroke="url(#dentalToothHighlight)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Precision dental scan line */}
          <path
            d="M31 35.5c2.8 1.5 6 2.2 9 2.2s6.2-.7 9-2.2"
            stroke="hsl(var(--primary))"
            strokeOpacity="0.6"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  )
}
