import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => {
  if (command === "build") {
    const env = { ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env };
    if (
      !env.VITE_SUPABASE_URL ||
      !(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY)
    ) {
      throw new Error(
        "Set the Lovable Cloud project URL and publishable key before building. See .env.example.",
      );
    }
  }
  return { base: process.env.SITE_BASE || "/" };
});
