import { cpSync } from 'node:fs';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { cli: 'src/cli.ts', index: 'src/index.ts' },
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  dts: { entry: { index: 'src/index.ts' } },
  clean: true,
  sourcemap: false,
  splitting: true,
  // Rules are data, not code: ship the YAML files next to the bundle.
  onSuccess: async () => {
    cpSync('src/rules', 'dist/rules', { recursive: true });
  },
});
