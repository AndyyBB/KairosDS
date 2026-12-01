import { useCallback, useEffect, useState } from 'react';
import api from '../../api/client';
import { primerError } from '../../api/errores';
import Aviso from '../../components/Aviso';
import Encabezado from '../../components/Encabezado';
import Paginacion from '../../components/Paginacion';
import { BaseDatosIcon } from '../../components/Iconos';
import { descargarRespaldo } from './RespaldarRegistros';

// Presentacion final: "Registros pasados". Lista de los respaldos generados antes (por
// ejemplo, uno del año pasado o de hace dos meses) para volver a descargarlos.
export default function RegistrosPasados() {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [estado, setEstado] = useState('');
  const [filtros, setFiltros] = useState({});
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState({ data: [], current_page: 1, last_page: 1, total: 0 });
  const [cargando, setCargando] = useState(true);
  const [descargando, setDescargando] = useState(null);
  const [error, setError] = useState('');
  const [errorRango, setErrorRango] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const res = await api.get('/respaldos', { params: { page: pagina, ...filtros } });
      setDatos(res.data);
      setError('');
    } catch (err) {
      setError(primerError(err, 'No se pudo cargar la lista de respaldos.'));
    } finally {
      setCargando(false);
    }
  }, [pagina, filtros]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  function buscar(e) {
    e.preventDefault();
    if (desde && hasta && desde > hasta) {
      setErrorRango('La fecha Desde no puede ser posterior a la fecha Hasta.');
      return;
    }
    setErrorRango('');
    setPagina(1);
    setFiltros({ desde: desde || undefined, hasta: hasta || undefined, estado: estado || undefined });
  }

  function limpiar() {
    setDesde('');
    setHasta('');
    setEstado('');
    setErrorRango('');
    setPagina(1);
    setFiltros({});
  }

  async function descargar(r) {
    setError('');
    setDescargando(r.id);
    try {
      await descargarRespaldo(r);
    } catch {
      setError('No se pudo descargar el respaldo. Intente nuevamente.');
    } finally {
      setDescargando(null);
    }
  }

  return (
    <div className="max-w-6xl">
      <Encabezado
        icono={<BaseDatosIcon size={22} />}
        titulo="Registros pasados"
        descripcion="Respaldos generados anteriormente. Filtra por fechas y presiona «Descargar» para guardar el que necesites."
      />
      <Aviso mensaje={error} tipo="error" onCerrar={() => setError('')} />

      <form onSubmit={buscar} noValidate className="bg-white rounded-xl border border-kairos-100/70 shadow-md p-5 mb-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
          <div>
            <label htmlFor="resp-desde" className="block text-sm font-medium text-gray-600 mb-1">Desde</label>
            <input id="resp-desde" type="date" className="input" value={desde} onChange={(e) => setDesde(e.target.value)} />
            {errorRango && <p className="text-xs text-red-600 mt-1">{errorRango}</p>}
          </div>
          <div>
            <label htmlFor="resp-hasta" className="block text-sm font-medium text-gray-600 mb-1">Hasta</label>
            <input id="resp-hasta" type="date" className="input" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </div>
          <div>
            <label htmlFor="resp-estado" className="block text-sm font-medium text-gray-600 mb-1">Estado</label>
            <select id="resp-estado" className="input" value={estado} onChange={(e) => setEstado(e.target.value)}>
              <option value="">Todos</option>
              <option value="completado">Completado</option>
              <option value="fallido">Fallido</option>
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" className="bg-kairos-gradient text-white rounded-lg px-5 py-2 text-sm font-medium shadow-glow">Buscar</button>
            <button type="button" onClick={limpiar} className="border border-gray-300 rounded-lg px-4 py-2 text-sm text-gray-700">Limpiar</button>
          </div>
        </div>
      </form>

      <div className="bg-white rounded-xl border border-kairos-100/70 shadow-md p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-semibold text-gray-800">Respaldos generados</h2>
          <span className="text-sm text-gray-500">{datos.total} respaldos</span>
        </div>
        <div className="overflow-x-auto rounded-lg border border-gray-100">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-kairos-50/80 text-kairos-800 text-left">
              <tr>
                <th className="px-4 py-2">Fecha y hora</th>
                <th className="px-4 py-2">Archivo</th>
                <th className="px-4 py-2">Tamaño</th>
                <th className="px-4 py-2">Generado por</th>
                <th className="px-4 py-2">Estado</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {datos.data.map((r) => (
                <tr key={r.id} className="border-t border-gray-100">
                  <td className="px-4 py-2 whitespace-nowrap">{r.fecha_hora}</td>
                  <td className="px-4 py-2 text-gray-600 break-all">{r.archivo}</td>
                  <td className="px-4 py-2 text-gray-600 whitespace-nowrap">{r.tamano}</td>
                  <td className="px-4 py-2 text-gray-600">{r.generado_por}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        r.estado === 'COMPLETADO' ? 'border-green-300 bg-green-50 text-green-700' : 'border-red-200 bg-red-50 text-red-700'
                      }`}
                    >
                      {r.estado}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right">
                    {r.disponible ? (
                      <button
                        type="button"
                        onClick={() => descargar(r)}
                        disabled={descargando === r.id}
                        className="border border-kairos-600 text-kairos-700 text-xs font-medium rounded-lg px-3 py-1.5 hover:bg-kairos-50 disabled:opacity-60 whitespace-nowrap"
                      >
                        {descargando === r.id ? 'Descargando...' : 'Descargar'}
                      </button>
                    ) : (
                      <span className="text-xs text-gray-400">No disponible</span>
                    )}
                  </td>
                </tr>
              ))}
              {!cargando && datos.data.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-gray-400">No hay respaldos en el periodo seleccionado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Paginacion pagina={datos.current_page} ultima={datos.last_page} total={datos.total} onCambiar={setPagina} />
      </div>
    </div>
  );
}
