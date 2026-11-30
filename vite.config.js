import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages 프로젝트 사이트 주소: https://<user>.github.io/fps-gear-diagnosis/
export default defineConfig({
  base: '/fps-gear-diagnosis/',
  plugins: [react()],
});
