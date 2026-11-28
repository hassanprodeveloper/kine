import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import { App } from './App';
import { getKine } from './kine';
import { connectStore, kineStore } from './store';

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
if (typeof window.kine !== 'undefined') void connectStore(getKine(), kineStore).ready.catch(() => undefined);
