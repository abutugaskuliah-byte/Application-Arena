import type { Config } from "tailwindcss";
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50:"#eef2ff",100:"#e0e7ff",500:"#6366f1",600:"#4f46e5",700:"#4338ca" },
        violet2: "#7c3aed"
      },
      fontFamily: { sans: ["'Plus Jakarta Sans'","Inter","system-ui","-apple-system","Segoe UI","Roboto","sans-serif"] },
      boxShadow: { soft: "0 10px 30px rgba(15,23,42,.08)", card: "0 2px 14px rgba(15,23,42,.06)" }
    }
  },
  plugins: []
};
export default config;
