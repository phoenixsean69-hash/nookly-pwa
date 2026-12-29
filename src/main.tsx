import { ErrorBoundary } from './components/feedback/ErrorBoundary';
import { NotificationProvider } from './components/feedback/NotificationProvider';
import './components/feedback/feedback.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import PwaUpdateNotice from './components/PwaUpdateNotice';
import App from './App';
import './styles.css';


ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><NotificationProvider><PwaUpdateNotice/><App/></NotificationProvider></ErrorBoundary></React.StrictMode>);
