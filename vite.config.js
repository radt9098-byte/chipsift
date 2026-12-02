import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// This is a purely static site: no Worker, no server functions, no bindings.
// The Cloudflare Vite plugin was removed because it wrote a wrangler.json and
// .assetsignore into dist/ (which then got published to the live site) and it
// served 404s for real paths like /videos instead of falling back to index.html.
//
// BASE_PATH lets the same build work on a GitHub Pages project site
// (https://user.github.io/repo/) and on Cloudflare Pages (root domain).
export default defineConfig({
  plugins: [react()],
  base: process.env.BASE_PATH || "/",
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
