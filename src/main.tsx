import './zodConfig'; // first: see the file for why
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource/jetbrains-mono/400.css';
import '@xyflow/react/dist/style.css';
import './theme/tokens.css';
import './styles.css';
import { App } from './app/App';
import { interceptLinks, upgradeHashLink } from './app/router';

upgradeHashLink(); // old '#/...' links, shared before the switch to real paths
interceptLinks();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
