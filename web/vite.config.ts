import { defineConfig } from "vite";

// Vercel sets this at build time. Social previews need an absolute image address.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const siteUrl = host ? `https://${host}` : "";

export default defineConfig({
  plugins: [
    { name: "site-url", transformIndexHtml: (html) => html.replaceAll("%SITE_URL%", siteUrl) },
  ],
});
