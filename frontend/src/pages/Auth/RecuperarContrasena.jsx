import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/client';
import { primerError } from '../../api/errores';
import KairosLogo from '../../components/KairosLogo';
import MarcoAcceso from '../../components/MarcoAcceso';
import { Etiqueta, MailIcon } from '../../components/Iconos';

// Sprint 4 (bug HU-39): formato estricto, el mismo que valida el backend (CorreoPermitido::FORMATO).
// Rechaza, por ejemplo, "maria@gmail", "maria@gmail.c", "maria@gmail.123" y "maría@gmail.com".
const FORMATO = /^[A-Za-z0-9_%+-]+(\.[A-Za-z0-9_%+-]+)*@([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;

// HU-39: Recuperacion de contrasena por correo. Se usa sin iniciar sesion.
export default function RecuperarContrasena() {
  const [correo, setCorreo] = useState('');
  const [exito, setExito] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    setExito('');
    setError('');
    const valor = correo.trim();
    if (!valor) {
      setError('El campo Correo electrónico es obligatorio.');
      return;
    }
    if (!FORMATO.test(valor)) {
      setError('El correo electrónico no es válido.');
      return;
    }
    setEnviando(true);
    try {
      const res = await api.post('/recuperar-contrasena', { correo_electronico: valor });
      setExito(res.data.message);
    } catch (err) {
      setError(primerError(err, 'No se pudo enviar el correo. Intente nuevamente en unos minutos.'));
    } finally {
      setEnviando(false);
    }
  }

  // Presentacion final: mismo estilo que la pantalla de Inicio (components/MarcoAcceso.jsx).
  return (
    <MarcoAcceso>
      <div className="mb-6">
        <div className="mb-6 flex justify-center lg:hidden">
          <KairosLogo size={64} />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-800">Recuperar contraseña</h1>
        <p className="mt-1 text-sm text-gray-500">
          Ingresa el correo con el que inicias sesión y te enviaremos una contraseña temporal.
        </p>
      </div>

      {exito && (
        <div role="status" className="mb-4 rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800">
          {exito}
        </div>
      )}

      <form onSubmit={enviar} noValidate className="space-y-4">
        <div>
          <Etiqueta icon={<MailIcon />}>Correo electrónico</Etiqueta>
          <input
            type="text"
            inputMode="email"
            autoComplete="username"
            className="input"
            value={correo}
            onChange={(e) => {
              setCorreo(e.target.value);
              setError('');
            }}
          />
          {error && <p className="text-sm text-red-600 mt-1">{error}</p>}
        </div>
        <button
          type="submit"
          disabled={enviando}
          className="w-full rounded-xl bg-kairos-gradient py-3 text-sm font-semibold text-white shadow-glow transition hover:shadow-glow-lg hover:brightness-110 disabled:opacity-60"
        >
          {enviando ? 'Enviando...' : 'Enviar contraseña temporal'}
        </button>
        <p className="text-center text-sm">
          <Link to="/login" className="text-kairos-700 font-semibold hover:underline">
            Volver al inicio de sesión
          </Link>
        </p>
      </form>
    </MarcoAcceso>
  );
}
