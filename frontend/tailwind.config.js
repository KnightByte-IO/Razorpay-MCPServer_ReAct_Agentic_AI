/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
      colors: {
        vault: {
          bg: "#08090c",
          panel: "#0d0f14",
          border: "rgba(255,255,255,0.08)",
        },
        approve: "#34d399",
        refuse: "#f87171",
        pending: "#fbbf24",
      },
      boxShadow: {
        glow: "0 0 40px -8px rgba(99,179,237,0.35)",
        "glow-green": "0 0 30px -6px rgba(52,211,153,0.45)",
        "glow-red": "0 0 30px -6px rgba(248,113,113,0.45)",
      },
      keyframes: {
        "pulse-ring": {
          "0%": { boxShadow: "0 0 0 0 rgba(99,179,237,0.5)" },
          "100%": { boxShadow: "0 0 0 14px rgba(99,179,237,0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        "pulse-ring": "pulse-ring 1.6s cubic-bezier(0.4,0,0.6,1) infinite",
        shimmer: "shimmer 2.5s linear infinite",
      },
    },
  },
  plugins: [],
};
