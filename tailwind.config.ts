import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#101827",
        panel: "#172235",
        accent: "#72e0b2",
      },
    },
  },
  plugins: [],
};

export default config;
