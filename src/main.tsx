import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/App';
import './ui/tokens.css';
import './ui/base.css';
import './app/shell.css';
import { Capacitor } from '@capacitor/core';
import { initializeAppearance } from './app/appearance';

if (Capacitor.isNativePlatform()) document.documentElement.classList.add('native-app');

void initializeAppearance().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
