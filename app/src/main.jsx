import { createRoot } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import './index.css';
import App from './App.jsx';
import { initPlatform } from './lib/platform/index.js';
import { guardClose } from './lib/platform/native.js';
import { isDirty } from './lib/records.js';
import { trackViewport } from './lib/viewport.js';

trackViewport();

initPlatform().then((p) => { if (p.name === 'native') guardClose(() => isDirty(), p.flush); }).then(() => createRoot(document.getElementById('root')).render(<App />));
