
import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import PrototypeApp from './prototype/PrototypeApp';
const LegacyApp = lazy(() => import('./App'));

const rootElement = document.getElementById('root');
const query = new URLSearchParams(location.search);
if (location.pathname==='/'&&(query.get('study')==='color'||query.get('demo')==='assignment')) {
  location.replace('/v0.5.1/'+location.search+location.hash);
} else if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <React.StrictMode>
      {window.location.pathname.startsWith('/legacy') ? <Suspense fallback={<div style={{ padding: 30 }}>Loading original workspace…</div>}><LegacyApp /></Suspense> : <PrototypeApp />}
    </React.StrictMode>
  );
}
