import { ErrorBoundary } from './components/feedback/ErrorBoundary';
import { NotificationProvider } from './components/feedback/NotificationProvider';
import './components/feedback/feedback.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';

registerSW({ immediate: true });
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><NotificationProvider><App/></NotificationProvider></ErrorBoundary></React.StrictMode>);
