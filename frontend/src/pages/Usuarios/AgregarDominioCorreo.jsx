import { useState } from 'react';
import api from '../../api/client';
import { erroresCampos, primerError } from '../../api/errores';
import Aviso from '../../components/Aviso';
import Encabezado from '../../components/Encabezado';
import { MailIcon } from '../../components/Iconos';

// Presentacion final: "Agregar dominios de correo". Solo la cuenta principal del sistema
// (ADMIN DE ADMINS) agrega dominios con los que se pueden registrar usuarios.
export default function AgregarDominioCorreo() {
  const [dominio, setDominio] = useState('');
  const [errorCampo, setErrorCampo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  async function agregar(e) {
    e.preventDefault();
    setMensaje('');
    setError('');
    setErrorCampo('');
    if (!dominio.trim()) {
      setErrorCampo('El campo Dominio es obligatorio.');
      return;
    }
    setGuardando(true);
    try {
      const res = await api.post('/dominios-correo', { dominio: dominio.trim().replace(/^@/, '') });
      setMensaje(res.data.message);
      setDominio('');
    } catch (err) {
      const campos = erroresCampos(err);
      if (campos.dominio) setErrorCampo(campos.dominio[0]);
      else setError(primerError(err, 'No se pudo agregar el dominio.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="max-w-3xl">
      <Encabezado
        icono={<MailIcon size={22} />}
        titulo="Agregar dominios de correo"
        descripcion="Agrega un dominio con el que se podrán registrar usuarios."
      />
      <Aviso mensaje={mensaje} onCerrar={() => setMensaje('')} />
      <Aviso mensaje={error} tipo="error" onCerrar={() => setError('')} />

      <form onSubmit={agregar} noValidate className="bg-white rounded-xl border border-kairos-100/70 shadow-md p-5">
        <label htmlFor="dominio-nuevo" className="block text-sm font-medium text-gray-600 mb-1">Dominio</label>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400">@</span>
            <input
              id="dominio-nuevo"
              className={`input pl-8 ${errorCampo ? 'input-error' : ''}`}
              placeholder="ejemplo.com"
              value={dominio}
              maxLength={100}
              autoComplete="off"
              onChange={(e) => {
                setDominio(e.target.value.replace(/\s/g, '').toLowerCase());
                setErrorCampo('');
              }}
            />
          </div>
          <button type="submit" disabled={guardando} className="bg-kairos-gradient text-white rounded-lg px-5 py-2 text-sm font-medium shadow-glow disabled:opacity-60">
            {guardando ? 'Agregando...' : 'Agregar dominio'}
          </button>
        </div>
        {errorCampo && <p className="text-xs text-red-600 mt-1">{errorCampo}</p>}
        <p className="text-xs text-gray-500 mt-2">Escribe solo el dominio, sin el nombre del usuario. Ejemplo: gmail.com o fcyt.umss.edu.bo</p>
      </form>
    </div>
  );
}
