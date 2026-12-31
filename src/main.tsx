import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { IconRegistryProvider } from './lib/iconStore.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <IconRegistryProvider>
    <App />
  </IconRegistryProvider>
);
