
import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import PrototypeApp from './prototype/PrototypeApp';
const LegacyApp = lazy(() => import('../App'));

const rootElement = document.getElementById('root');
if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <React.StrictMode>
      {window.location.pathname.startsWith('/legacy') ? <Suspense fallback={<div style={{ padding: 30 }}>Loading original workspace…</div>}><LegacyApp /></Suspense> : <PrototypeApp />}
    </React.StrictMode>
  );
}
