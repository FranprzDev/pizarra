import React from 'react';
import { createRoot } from 'react-dom/client';
import 'tldraw/tldraw.css';
import './ui/app.css';
import { App } from './ui/App.jsx';

createRoot(document.getElementById('root')).render(<App />);
