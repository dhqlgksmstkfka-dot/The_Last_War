import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { SUPABASE_URL } from './src/net/config.ts';

/** 배포본에만 CSP를 넣는다 (개발 서버는 인라인 스크립트를 쓴다) */
const csp: Plugin = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta',
    injectTo: 'head-prepend',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        `connect-src 'self' ${SUPABASE_URL} ${SUPABASE_URL.replace('https:', 'wss:')}`,
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; '),
    },
  }],
};

export default defineConfig({ plugins: [react(), csp], base: './' });
