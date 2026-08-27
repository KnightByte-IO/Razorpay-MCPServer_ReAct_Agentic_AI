/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ["Plus Jakarta Sans", "system-ui", "sans-serif"],
        display: ["Instrument Serif", "Georgia", "serif"],
        mono: ["Plus Jakarta Sans", "system-ui", "sans-serif"],
      },
      colors: {
        nw: {
          bg: "var(--nw-bg)",
          ink: "var(--nw-ink)",
          muted: "var(--nw-muted)",
          line: "var(--nw-line)",
          surface: "var(--nw-surface)",
          brand: "var(--nw-brand)",
          brandDark: "var(--nw-brand-dark)",
          soft: "var(--nw-soft)",
          accent: "var(--nw-accent)",
          accentDark: "var(--nw-accent-dark)",
          accentSoft: "var(--nw-accent-soft)",
          ok: "var(--nw-ok)",
          warn: "var(--nw-warn)",
        },
        mk: {
          bg: "#e4ebf0",
          header: "#028577",
          headerDark: "#016659",
          surface: "#ffffff",
          ink: "#071018",
          muted: "#2f404c",
          line: "#a9b8c4",
          price: "#071018",
          green: "#046c4e",
          yellow: "#9fddd4",
          cart: "#028577",
          star: "#028577",
        },
        vault: {
          bg: "#e4ebf0",
          panel: "#ffffff",
          panel2: "#eef4f7",
          border: "rgba(7,16,24,0.12)",
          borderStrong: "rgba(2,133,119,0.4)",
        },
        accent: {
          cyan: "#60a5fa",
          cyanBright: "#93c5fd",
          emerald: "#3b82f6",
          amber: "#7dd3fc",
          crimson: "#1e3a8a",
        },
      },
      boxShadow: {
        "glow-cyan": "0 0 40px -6px rgba(59,130,246,0.45)",
        "glow-cyan-lg": "0 0 80px -12px rgba(37,99,235,0.4)",
        "glow-green": "0 0 30px -6px rgba(59,130,246,0.45)",
        "glow-amber": "0 0 30px -6px rgba(125,211,252,0.4)",
        "glow-red": "0 0 30px -6px rgba(30,64,175,0.5)",
        "glow-red-lg": "0 0 60px -8px rgba(30,58,138,0.45)",
        "inner-highlight": "inset 0 1px 0 0 rgba(191,219,254,0.12)",
      },
      backgroundImage: {
        "grid-faint":
          "linear-gradient(to right, rgba(147,197,253,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(147,197,253,0.06) 1px, transparent 1px)",
      },
      backgroundSize: {
        grid: "28px 28px",
      },
      keyframes: {
        "pulse-ring": {
          "0%": { boxShadow: "0 0 0 0 rgba(59,130,246,0.5)" },
          "100%": { boxShadow: "0 0 0 14px rgba(59,130,246,0)" },
        },
        "pulse-ring-amber": {
          "0%": { boxShadow: "0 0 0 0 rgba(125,211,252,0.5)" },
          "100%": { boxShadow: "0 0 0 10px rgba(125,211,252,0)" },
        },
        "pulse-dot": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.35" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        "glow-text": {
          "0%, 100%": { filter: "drop-shadow(0 0 6px currentColor)" },
          "50%": { filter: "drop-shadow(0 0 14px currentColor)" },
        },
        "gate-sweep": {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(100%)" },
        },
        "slide-in-right": {
          "0%": { transform: "translateX(12px)", opacity: "0" },
          "100%": { transform: "translateX(0)", opacity: "1" },
        },
      },
      animation: {
        "pulse-ring": "pulse-ring 1.8s cubic-bezier(0.4,0,0.6,1) infinite",
        "pulse-ring-amber": "pulse-ring-amber 1.6s cubic-bezier(0.4,0,0.6,1) infinite",
        "pulse-dot": "pulse-dot 1.6s ease-in-out infinite",
        shimmer: "shimmer 2.5s linear infinite",
        "glow-text": "glow-text 2.4s ease-in-out infinite",
        "gate-sweep": "gate-sweep 1.8s ease-in-out infinite",
        "slide-in-right": "slide-in-right 0.3s ease-out",
      },
    },
  },
  plugins: [],
};
