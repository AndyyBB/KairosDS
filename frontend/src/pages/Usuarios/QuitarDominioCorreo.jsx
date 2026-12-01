import { useEffect, useState } from 'react';
import api from '../../api/client';
import { primerError } from '../../api/errores';
import Aviso from '../../components/Aviso';
import Encabezado from '../../components/Encabezado';
import { MailIcon } from '../../components/Iconos';

// Presentacion final: "Quitar dominios de correo". Solo la cuenta principal del sistema
// (ADMIN DE ADMINS) quita dominios: ya no se podran registrar usuarios con ellos y los
// usuarios que ya lo usan quedan inactivos.
export default function QuitarDominioCorreo() {
  const [dominios, setDominios] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [quitando, setQuitando] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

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

  async function quitar(d) {
    const texto =
      d.usuarios > 0
        ? `¿Quitar el dominio @${d.dominio}? Ya no se podrán registrar usuarios con ese dominio. Los ${d.usuarios} usuario(s) que lo usan quedarán inactivos.`
        : `¿Quitar el dominio @${d.dominio}? Ya no se podrán registrar usuarios con ese dominio.`;
    if (!confirm(texto)) return;
    setMensaje('');
    setError('');
    setQuitando(d.id);
    try {
      const res = await api.delete(`/dominios-correo/${d.id}`);
      setMensaje(res.data.message);
      await cargar();
    } catch (err) {
      setError(primerError(err, 'No se pudo quitar el dominio.'));
    } finally {
      setQuitando(null);
    }
  }

  return (
    <div className="max-w-3xl">
      <Encabezado
        icono={<MailIcon size={22} />}
        titulo="Quitar dominios de correo"
        descripcion="Quita un dominio: ya no se podrán registrar usuarios con él."
      />
      <Aviso mensaje={mensaje} onCerrar={() => setMensaje('')} />
      <Aviso mensaje={error} tipo="error" onCerrar={() => setError('')} />

      <div className="bg-white rounded-xl border border-kairos-100/70 shadow-md overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-kairos-50/80 text-kairos-800 text-left">
            <tr>
              <th className="px-4 py-2">Dominio</th>
              <th className="px-4 py-2 w-56" />
            </tr>
          </thead>
          <tbody>
            {dominios.map((d) => (
              <tr key={d.id} className="border-t border-gray-100">
                <td className="px-4 py-2 font-medium text-gray-800">@{d.dominio}</td>
                <td className="px-4 py-2 text-right">
                  {d.principal ? (
                    <span className="text-xs text-gray-500">Dominio de la cuenta principal</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => quitar(d)}
                      disabled={quitando !== null}
                      className="rounded-lg border border-red-500 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      {quitando === d.id ? 'Quitando...' : 'Quitar'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {!cargando && dominios.length === 0 && (
              <tr>
                <td colSpan={2} className="px-4 py-6 text-center text-gray-400">No hay dominios registrados.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
