import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { startPwa } from './app/pwa';
import { makeAT } from './app/strings';
import { detectLang } from './i18n';
import { CrashScreen } from './screens/CrashScreen';
import { ErrorBoundary } from './ui/ErrorBoundary';
import './styles.css';

startPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Screens have their own boundary inside App; this one catches a failure of the shell itself. */}
    <ErrorBoundary fallback={<div className="app"><CrashScreen at={makeAT(detectLang())} /></div>}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
