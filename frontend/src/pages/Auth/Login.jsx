import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../api/AuthContext';
import { primerError } from '../../api/errores';
import KairosLogo from '../../components/KairosLogo';
import MarcoAcceso from '../../components/MarcoAcceso';
import { EyeIcon, EyeOffIcon, Etiqueta, MailIcon, LockIcon } from '../../components/Iconos';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [correo, setCorreo] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [error, setError] = useState(null);
  const [cargando, setCargando] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setCargando(true);
    try {
      await login(correo, password);
      navigate('/');
    } catch (err) {
      // HU-16: por seguridad nunca se indica cual dato esta mal. Las respuestas 401 y 422
      // ya traen un mensaje general; cualquier otro problema (servidor apagado, base de
      // datos sin conexion) se muestra con un mensaje general sin detalles tecnicos.
      const estado = err?.response?.status;
      setError(
        estado === 401 || estado === 422
          ? primerError(err, 'Correo o contraseña incorrectos.')
          : 'No se pudo iniciar sesión. Intente nuevamente en unos minutos.'
      );
    } finally {
      setCargando(false);
    }
  }

  // Presentacion final: mismo estilo que la pantalla de Inicio (components/MarcoAcceso.jsx).
  return (
    <MarcoAcceso>
      <div className="mb-7">
        <div className="mb-6 flex justify-center lg:hidden">
          <KairosLogo size={64} />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-800">Iniciar sesión</h1>
        <p className="mt-1 text-sm text-gray-500">Ingresa con tu correo electrónico y tu contraseña.</p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <Etiqueta icon={<MailIcon />}>Correo electrónico</Etiqueta>
          <input
            type="text"
            autoComplete="username"
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            className="input"
          />
        </div>
        <div>
          <Etiqueta icon={<LockIcon />}>Contraseña</Etiqueta>
          {/* HU-16 criterio 3: ojo siempre visible (también con autocompletado) para ver/ocultar la contraseña */}
          <div className="relative">
            <input
              type={verPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input pr-10"
            />
            <button
              type="button"
              onClick={() => setVerPassword((v) => !v)}
              aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              title={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-kairos-600"
            >
              {verPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={cargando}
          className="w-full rounded-xl bg-kairos-gradient py-3 text-sm font-semibold text-white shadow-glow transition hover:shadow-glow-lg hover:brightness-110 disabled:opacity-60"
        >
          {cargando ? 'Ingresando...' : 'Ingresar'}
        </button>

        {/* HU-39: recuperacion de contraseña por correo */}
        <p className="text-center text-sm">
          <Link to="/recuperar-contrasena" className="text-kairos-700 font-semibold hover:underline">
            ¿Olvidaste tu contraseña?
          </Link>
        </p>
      </form>
    </MarcoAcceso>
  );
}
