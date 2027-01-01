import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import PwaUpdatePrompt from './components/PwaUpdatePrompt';
import { initSentry } from './lib/sentry';
import './index.css';

initSentry();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <>
      <App />
      <PwaUpdatePrompt />
    </>
  </StrictMode>
);
