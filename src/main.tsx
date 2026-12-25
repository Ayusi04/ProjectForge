import {createRoot} from 'react-dom/client';
import './config/monaco';
import App from './App.tsx';
import {SpaceMotionProvider} from './components/space/SpaceBackdrop';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <SpaceMotionProvider>
    <App />
  </SpaceMotionProvider>
);
