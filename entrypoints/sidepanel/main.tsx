import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App.tsx';
import './style.css';

const root = document.getElementById('root');
if (!root) throw new Error('Restyle: #root missing from sidepanel/index.html');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
