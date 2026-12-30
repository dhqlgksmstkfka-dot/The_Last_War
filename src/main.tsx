import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';
import { Settings } from './ui/Settings.tsx';
import { applyTheme, isDark } from './ui/theme.ts';
import './ui/styles.css';

applyTheme(isDark());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Settings />
  </StrictMode>,
);
