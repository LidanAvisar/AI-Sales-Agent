/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  "#f0f4ff",
          100: "#dde7ff",
          200: "#b8ccff",
          300: "#85a8ff",
          400: "#4d7bff",
          500: "#1e4fff",   // primary;;
          600: "#1240e0",
          700: "#0e30b8",
          800: "#0b268f",
          900: "#071a6e",
        },
        surface: {
          base:    "#0a0d14",
          raised:  "#111520",
          overlay: "#181d2c",
          border:  "#252c40",
        },
        accent: {
          green:  "#00d68f",
          amber:  "#ffb547",
          red:    "#ff4d6a",
          purple: "#a855f7",
        },
      },
      fontFamily: {
        display: ["'DM Serif Display'", "Georgia", "serif"],
        body:    ["'DM Sans'", "system-ui", "sans-serif"],
        mono:    ["'JetBrains Mono'", "monospace"],
      },
      borderRadius: {
        xl:  "1rem",
        "2xl": "1.5rem",
        "3xl": "2rem",
      },
      boxShadow: {
        glow:    "0 0 24px rgba(30, 79, 255, 0.35)",
        "glow-green": "0 0 20px rgba(0, 214, 143, 0.30)",
      },
    },
  },
  plugins: [],
};
