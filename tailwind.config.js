/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: ["./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontSize: {
        "ui-meta": ["0.875rem", { lineHeight: "1.45" }],
        "ui-body": ["1rem", { lineHeight: "1.5" }],
        "ui-section": ["1.125rem", { lineHeight: "1.3" }],
        "ui-title": ["1.25rem", { lineHeight: "1.25" }],
        "ui-page": ["1.5rem", { lineHeight: "1.2" }],
        "display-heading": [
          "clamp(2rem, 1.45rem + 2.5vw, 3.5rem)",
          { lineHeight: "1.15" },
        ],
        "display-section": [
          "clamp(1.5rem, 1.35rem + 0.75vw, 2rem)",
          { lineHeight: "1.25" },
        ],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        "state-complete": {
          DEFAULT: "hsl(var(--state-complete) / <alpha-value>)",
          solid: "hsl(var(--state-complete-solid) / <alpha-value>)",
          ink: "hsl(var(--state-complete-ink) / <alpha-value>)",
          foreground: "hsl(var(--state-complete-foreground) / <alpha-value>)",
          glow: "hsl(var(--state-complete-glow) / <alpha-value>)",
        },
        "state-micro": {
          DEFAULT: "hsl(var(--state-micro) / <alpha-value>)",
          foreground: "hsl(var(--state-micro-foreground) / <alpha-value>)",
        },
        "state-rest": {
          DEFAULT: "hsl(var(--state-rest) / <alpha-value>)",
          ink: "hsl(var(--state-rest-ink) / <alpha-value>)",
          foreground: "hsl(var(--state-rest-foreground) / <alpha-value>)",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
}
