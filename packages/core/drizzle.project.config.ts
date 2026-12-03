import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/project/schema.ts',
  out: '../../migrations/project',
});
