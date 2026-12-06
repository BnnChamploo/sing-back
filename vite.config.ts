import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages: bnnchamploo.github.io/sing-back
export default defineConfig({
  plugins: [react()],
  base: '/sing-back/',
  test: { environment: 'node' },
} as any);
