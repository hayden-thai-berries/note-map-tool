import { createRoot } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import './index.css';
import App from './App.jsx';
import { initPlatform } from './lib/platform/index.js';

initPlatform().then(() => createRoot(document.getElementById('root')).render(<App />));
