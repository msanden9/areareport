import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
// GitHub Pages serves the site at /areareport/
export default defineConfig({ base: '/areareport/', plugins: [preact()] });
