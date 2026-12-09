import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Static output: every page is pre-rendered to plain HTML at build time (best for SEO and speed, no server to run).
// SITE_URL is the public origin (canonical URLs, sitemap, Open Graph). Set it for production builds.
export default defineConfig({
  site: process.env.SITE_URL ?? 'https://kine-studio.vercel.app',
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file' },
  integrations: [sitemap({ filter: (page) => !page.endsWith('/404'), lastmod: new Date(), changefreq: 'weekly', priority: 0.7 })],
  compressHTML: true,
});
