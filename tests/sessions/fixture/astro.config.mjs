import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
export default defineConfig({devToolbar:{enabled:false},output:'server',base:process.env.BASE_PATH||'/',integrations:[react()],vite:{plugins:[tailwindcss()],resolve:{alias:[{find:/^(?:(?:\.\.\/)+lib\/|\.\/)torn-api$/,replacement:fileURLToPath(new URL('./torn-fixture.ts',import.meta.url))}]},server:{fs:{allow:[fileURLToPath(new URL('../../../',import.meta.url))]}}}});
