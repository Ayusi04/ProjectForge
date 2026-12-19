import {createRoot} from 'react-dom/client';
import './config/monaco';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);
