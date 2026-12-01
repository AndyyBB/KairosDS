import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './api/AuthContext.jsx';
import './index.css';
import { aplicarTema, temaGuardado } from './utils/tema';

// Presentacion final: el tema (claro u oscuro) se aplica antes de mostrar la pantalla.
aplicarTema(temaGuardado());

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
