import type { APIRoute } from 'astro';

// AI assistants may read the site so they can answer questions about Kine. See /llms.txt.
const AI_AGENTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'anthropic-ai', 'Google-Extended', 'PerplexityBot', 'Perplexity-User', 'Applebot-Extended', 'CCBot'];

export const GET: APIRoute = ({ site }) => {
  const agents = AI_AGENTS.map((a) => `User-agent: ${a}\nAllow: /\n`).join('\n');
  return new Response(
    `User-agent: *\nAllow: /\n\n${agents}\nSitemap: ${new URL('/sitemap-index.xml', site).href}\n# LLM summary: ${new URL('/llms.txt', site).href}\n`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
};
