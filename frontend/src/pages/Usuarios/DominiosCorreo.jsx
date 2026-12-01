import { useEffect, useState } from 'react';
import api from '../../api/client';
import { useAuth } from '../../api/AuthContext';
import { erroresCampos, primerError } from '../../api/errores';
import Aviso from '../../components/Aviso';
import Encabezado from '../../components/Encabezado';
import { MailIcon } from '../../components/Iconos';

// Presentacion final: dominios de correo permitidos para registrar usuarios. Todos los
// administradores ven la lista, pero solo la cuenta principal del sistema
// (kairosdigitalsystems1@gmail.com) puede agregar o quitar dominios.
export default function DominiosCorreo() {
  const { usuario } = useAuth();
  const principal = Boolean(usuario?.admin_principal);
  const [dominios, setDominios] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [nuevo, setNuevo] = useState('');
  const [errorCampo, setErrorCampo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [buscar, setBuscar] = useState('');

  async function cargar() {
    try {
      const res = await api.get('/dominios-correo');
      setDominios(res.data);
    } catch (err) {
      setError(primerError(err, 'No se pudo cargar la lista de dominios.'));
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function agregar(e) {
    e.preventDefault();
    setMensaje('');
    setError('');
    setErrorCampo('');
    if (!nuevo.trim()) {
      setErrorCampo('El campo Dominio es obligatorio.');
      return;
    }
    setGuardando(true);
    try {
      const res = await api.post('/dominios-correo', { dominio: nuevo.trim() });
      setMensaje(res.data.message);
      setNuevo('');
      await cargar();
    } catch (err) {
      const campos = erroresCampos(err);
      if (campos.dominio) setErrorCampo(campos.dominio[0]);
      else setError(primerError(err, 'No se pudo agregar el dominio.'));
    } finally {
      setGuardando(false);
    }
  }

  async function quitar(d) {
    const texto =
      d.usuarios > 0
        ? `¿Quitar el dominio @${d.dominio}? Ya no se podrán registrar usuarios con ese dominio. Los ${d.usuarios} usuario(s) que ya lo usan no se modifican.`
        : `¿Quitar el dominio @${d.dominio}? Ya no se podrán registrar usuarios con ese dominio.`;
    if (!confirm(texto)) return;
    setMensaje('');
    setError('');
    try {
      const res = await api.delete(`/dominios-correo/${d.id}`);
      setMensaje(res.data.message);
      await cargar();
    } catch (err) {
      setError(primerError(err, 'No se pudo quitar el dominio.'));
    }
  }

  const t = buscar.trim().toLowerCase().replace(/^@/, '');
  const visibles = dominios.filter((d) => !t || d.dominio.includes(t));

  return (
    <div className="max-w-4xl">
      <Encabezado
        icono={<MailIcon size={22} />}
        titulo="Dominios de correo"
        descripcion="Dominios con los que se pueden registrar usuarios. Solo la cuenta principal del sistema puede agregarlos o quitarlos."
      />
      <Aviso mensaje={mensaje} onCerrar={() => setMensaje('')} />
      <Aviso mensaje={error} tipo="error" onCerrar={() => setError('')} />

      {principal ? (
        <form onSubmit={agregar} noValidate className="bg-white rounded-xl border border-kairos-100/70 shadow-md p-5 mb-5">
          <label htmlFor="dominio-nuevo" className="block text-sm font-medium text-gray-600 mb-1">Agregar dominio</label>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400">@</span>
              <input
                id="dominio-nuevo"
                className={`input pl-8 ${errorCampo ? 'input-error' : ''}`}
                placeholder="ejemplo.com"
                value={nuevo}
                maxLength={100}
                autoComplete="off"
                onChange={(e) => {
                  setNuevo(e.target.value.replace(/\s/g, '').toLowerCase());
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
      ) : (
        <p className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Solo la cuenta principal del sistema puede agregar o quitar dominios de correo. Aquí puedes consultar los dominios permitidos.
        </p>
      )}

      <div className="bg-white rounded-xl border border-kairos-100/70 shadow-md p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="text-base font-semibold text-gray-800">Dominios permitidos</h2>
          <span className="text-sm text-gray-500">{dominios.length} dominios</span>
        </div>
        <input className="input mb-3" placeholder="Buscar dominio" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar dominio" />
        <div className="overflow-x-auto rounded-lg border border-gray-100">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-kairos-50/80 text-kairos-800 text-left">
              <tr>
                <th className="px-4 py-2">Dominio</th>
                <th className="px-4 py-2">Usuarios que lo usan</th>
                <th className="px-4 py-2">Agregado por</th>
                <th className="px-4 py-2">Fecha</th>
                {principal && <th className="px-4 py-2 w-24" />}
              </tr>
            </thead>
            <tbody>
              {visibles.map((d) => (
                <tr key={d.id} className="border-t border-gray-100">
                  <td className="px-4 py-2 font-medium text-gray-800">@{d.dominio}</td>
                  <td className="px-4 py-2 text-gray-600">{d.usuarios}</td>
                  <td className="px-4 py-2 text-gray-600">{d.registrado_por}</td>
                  <td className="px-4 py-2 text-gray-600">{d.fecha}</td>
                  {principal && (
                    <td className="px-4 py-2 text-right">
                      <button type="button" onClick={() => quitar(d)} className="rounded-lg border border-red-500 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-50">
                        Quitar
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {!cargando && visibles.length === 0 && (
                <tr>
                  <td colSpan={principal ? 5 : 4} className="px-4 py-6 text-center text-gray-400">No hay dominios que coincidan con la búsqueda.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
