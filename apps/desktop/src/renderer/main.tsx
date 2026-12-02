import { createRoot } from 'react-dom/client';
// DL-48: the design system's only CSS vocabulary, imported once, then the app globals.
import '@design/tokens/tokens.css';
import '@design/components/bundle.css';
import './styles/progress.css';
import './styles/legacy-aliases.css';
import './styles/base.css';
import './styles/canvas.css';
import { App } from './App';
import { getKine } from './kine';
import { connectStore, kineStore } from './store';
import { browserThemeEnv, initTheme } from './theme';

declare const __KINE_TEST_MODE__: boolean;

initTheme(browserThemeEnv());
const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
if (typeof window.kine !== 'undefined') void connectStore(getKine(), kineStore).ready.catch(() => undefined);
// Test builds only (Q-1-26, Q-1-89): e2e drives navigation through the store; tree-shaken from release builds.
if (__KINE_TEST_MODE__) (window as unknown as { __kineStore?: typeof kineStore }).__kineStore = kineStore;
