import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../../api/client';
import { primerError } from '../../api/errores';
import Encabezado from '../../components/Encabezado';
import Aviso from '../../components/Aviso';
import Paginacion from '../../components/Paginacion';
import { AlertaIcon } from '../../components/Iconos';
import { CampoExamen, tarjeta, useExamenes } from '../../components/Sprint3';
import { VentanaRiesgo } from '../ControlIngreso/VentanaRiesgo';

const POR_PAGINA = 10;

// Prueba con la licenciada: el registro de incidencias de la central de riesgos sale de la
// pantalla de Control de ingreso (que quedaba muy cargada) y pasa a Incidencias. Se elige el
// examen, se ven sus intentos de ingreso indebido y se registra la incidencia de cada uno.
export default function RegistrarIncidencia() {
  const { examenes, cargando } = useExamenes('/consultas/examenes', { alcance: 'todos' });
  // Desde Monitoreo se llega con ?examen=ID.
  const [params] = useSearchParams();
  const [examenId, setExamenId] = useState(params.get('examen') ?? '');
  const [intentos, setIntentos] = useState([]);
  const [tipos, setTipos] = useState([]);
  const [cargandoIntentos, setCargandoIntentos] = useState(false);
  const [buscar, setBuscar] = useState('');
  // Prueba con la licenciada: por defecto todos los intentos y los mismos filtros que la
  // central de riesgos del examen (buscar y nivel de riesgo).
  const [nivel, setNivel] = useState('');
  const [pagina, setPagina] = useState(1);
  const [ventana, setVentana] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  const cargar = useCallback(async (id) => {
    if (!id) {
      setIntentos([]);
      return;
    }
    setCargandoIntentos(true);
    try {
      const { data } = await api.get(`/control-ingreso/examenes/${id}/riesgos`);
      setIntentos(data.riesgos ?? []);
      setTipos(data.tipos ?? []);
      setError('');
    } catch (err) {
      setIntentos([]);
      setError(primerError(err, 'No se pudo cargar la central de riesgos del examen.'));
    } finally {
      setCargandoIntentos(false);
    }
  }, []);

  useEffect(() => {
    setPagina(1);
    setVentana(null);
    cargar(examenId);
  }, [examenId, cargar]);

  const texto = buscar.trim().toLowerCase();
  const filtrados = intentos.filter(
    (i) =>
      (!nivel || i.nivel === nivel) &&
      (!texto || [i.codigo, i.nombre].some((v) => String(v ?? '').toLowerCase().includes(texto)))
  );
  const ultima = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const visibles = filtrados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const sinIncidencia = intentos.filter((i) => !i.incidencia).length;

  return (
    <div className="max-w-5xl">
      <Encabezado
        icono={<AlertaIcon size={22} />}
        titulo="Registrar incidencia"
        descripcion="Elige un examen y registra la incidencia de los intentos de ingreso que quedaron en su central de riesgos."
      />
      <Aviso mensaje={mensaje} onCerrar={() => setMensaje('')} />
      <Aviso mensaje={error} tipo="error" onCerrar={() => setError('')} />

      <div className={`${tarjeta} p-5 mb-5`}>
        <CampoExamen
          examenes={examenes}
          cargando={cargando}
          valor={examenId}
          onCambiar={setExamenId}
          vacio="No hay exámenes asignados a tu cuenta."
        />
      </div>

      {examenId && (
        <div className={`${tarjeta} p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-lg font-semibold text-gray-800">Central de riesgos del examen</h2>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-gray-100 px-3 py-1 font-medium text-gray-700">{intentos.length} intentos</span>
              <span className="rounded-full bg-amber-100 px-3 py-1 font-medium text-amber-800">{sinIncidencia} sin incidencia</span>
            </div>
          </div>

          {/* Cuando todos los intentos ya tienen su incidencia (la ventana de Control de ingreso
              la registra en el momento y el ingreso tardio la registra el sistema), aqui no queda
              nada por registrar: se explica y se indica donde registrar otras incidencias. */}
          {!cargandoIntentos && sinIncidencia === 0 && (
            <div className="mb-3 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
              <p className="font-semibold">
                {intentos.length ? 'Todos los intentos de este examen ya tienen su incidencia registrada.' : 'Este examen no tiene intentos de ingreso indebido.'}
              </p>
              <p className="mt-1 text-green-900">
                {intentos.length ? 'Con "Ver detalle" puedes revisarlas o agregarles evidencias. ' : ''}
                Para registrar algo que pasó durante el examen usa{' '}
                <Link to="/incidencias/situacion" className="font-semibold underline">Registrar situación excepcional</Link> (uso de celular,
                malestar, cambio de ambiente) o{' '}
                <Link to="/incidencias/expulsion" className="font-semibold underline">Registrar expulsión</Link>.
              </p>
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2 mb-3">
            <input
              className="input"
              placeholder="Buscar por código o nombre"
              value={buscar}
              onChange={(e) => {
                setBuscar(e.target.value);
                setPagina(1);
              }}
              aria-label="Buscar por código o nombre"
            />
            <select
              className="input"
              aria-label="Nivel de riesgo"
              value={nivel}
              onChange={(e) => {
                setNivel(e.target.value);
                setPagina(1);
              }}
            >
              <option value="">Todos los riesgos</option>
              <option value="Alto">Riesgo alto</option>
              <option value="Medio">Riesgo medio</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-kairos-50/80 text-kairos-800 text-left">
                <tr>
                  <th className="px-3 py-2">Hora</th>
                  <th className="px-3 py-2">Código / documento</th>
                  <th className="px-3 py-2">Estudiante</th>
                  <th className="px-3 py-2">Motivo</th>
                  <th className="px-3 py-2">Riesgo</th>
                  <th className="px-3 py-2">Incidencia</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((i) => (
                  <tr key={i.id} className={`border-t border-gray-100 ${ventana?.riesgo.id === i.id ? 'bg-amber-50' : 'hover:bg-gray-50'}`}>
                    <td className="px-3 py-2 whitespace-nowrap">{i.hora}</td>
                    <td className="px-3 py-2">{i.codigo}</td>
                    <td className="px-3 py-2">{i.nombre ?? <span className="text-red-700 font-medium">Persona no registrada</span>}</td>
                    <td className="px-3 py-2">
                      <span className="rounded-full bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 text-xs whitespace-nowrap">
                        {i.motivo}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          i.nivel === 'Alto' ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {i.nivel}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {i.incidencia ? (
                        <button
                          type="button"
                          onClick={() => setVentana({ riesgo: i })}
                          className="text-left text-xs text-green-700 w-56 whitespace-normal hover:underline"
                        >
                          <span className="font-semibold">Registrada: {i.incidencia.tipo} ({i.incidencia.hora})</span>
                          <span className="block text-kairos-700">Ver detalle</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setVentana({ riesgo: i })}
                          className="rounded-lg border border-amber-500 px-3 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50 whitespace-nowrap"
                        >
                          Registrar incidencia
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!cargandoIntentos && filtrados.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-gray-400">
                      {!intentos.length ? 'No hay intentos registrados en este examen.' : 'No hay intentos que coincidan con la búsqueda.'}
                    </td>
                  </tr>
                )}
                {cargandoIntentos && !intentos.length && (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-gray-400">Cargando...</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Paginacion pagina={pagina} ultima={ultima} total={filtrados.length} onCambiar={setPagina} />
        </div>
      )}

      {ventana && (
        <VentanaRiesgo
          key={ventana.riesgo.id}
          riesgo={ventana.riesgo}
          contexto={null}
          tipos={tipos}
          puedeRegistrar
          onRegistrada={(r, texto) => {
            setVentana({ riesgo: r });
            if (texto) setMensaje(texto);
            cargar(examenId);
          }}
          onCerrar={() => setVentana(null)}
        />
      )}
    </div>
  );
}
