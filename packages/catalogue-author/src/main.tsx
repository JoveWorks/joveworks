/**
 * The entry point. Nothing but mounting: the app is a static page with no
 * backend, so there is no session to establish and nothing to fetch.
 */

// First: every chosen domain's kinds, before any catalogue is read.
import 'virtual:joveworks-domains/kernel';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './styles.css';

import { App } from './App';

const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root to mount into');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
