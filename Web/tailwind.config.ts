import type { Config } from "tailwindcss";

const config: Config = {
    content: [
        "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
        "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
        "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    ],
    theme: {
        extend: {
            colors: {
                background: "var(--background)",
                foreground: "var(--foreground)",
                surface: {
                    DEFAULT: "var(--surface)",
                    subtle: "var(--surface-subtle)",
                    elevated: "var(--surface-elevated)",
                },
                primary: {
                    DEFAULT: "var(--primary)",
                    dark: "var(--primary-dark)",
                    foreground: "var(--primary-foreground)",
                },
                secondary: {
                    DEFAULT: "var(--secondary)",
                    dark: "var(--muted-dark)",
                },
                accent: {
                    DEFAULT: "var(--accent)",
                    highlight: "var(--primary)",
                },
                border: "var(--border)",
            },
            boxShadow: {
                "subtle": "0 1px 2px 0 rgba(0, 0, 0, 0.4)",
                "card": "0 4px 20px -2px rgba(0, 0, 0, 0.5)",
                "elevation": "0 10px 30px -5px rgba(0, 0, 0, 0.7)",
            },
        },
    },
    plugins: [],
};
export default config;
