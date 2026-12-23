import { useEffect, useMemo, useState } from 'react';
import api from '../../api/client';
import { primerError } from '../../api/errores';

// Estado del ingreso y del examen (Control de ingreso). Prueba con la licenciada:
// - El examen empieza cuando se toca "Iniciar examen" (no a la hora programada): mientras
//   tanto todos entran a tiempo; despues, los que llegan entran como tardios (con incidencia).
// - Ya no hay "Cerrar ingreso": la puerta la cierra el docente; los que no entraron quedan
//   como ausentes.
// - Observacion de la licenciada: el tiempo efectivo del examen corre recien desde que se toca
//   "Iniciar examen". El reloj muestra cuanto falta para que termine (inicio real + duracion).
// - Poco texto: estado, contador, reloj y botones de accion.
// - "Iniciar examen" aparece recien a la hora programada.

// Reloj del servidor: la diferencia con el reloj del celular se corrige con "ahora_iso".
function useAhora(ventana) {
  const desfase = useMemo(() => (ventana?.ahora_iso ? Date.parse(ventana.ahora_iso) - Date.now() : 0), [ventana?.ahora_iso]);
  const [ahora, setAhora] = useState(() => Date.now() + desfase);
  useEffect(() => {
    setAhora(Date.now() + desfase);
    const t = setInterval(() => setAhora(Date.now() + desfase), 1000);
    return () => clearInterval(t);
  }, [desfase]);
  return ahora;
}

// 1234 s -> "20:34"; 4000 s -> "1:06:40"
function reloj(segundos) {
  const s = Math.max(0, Math.floor(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

const ESTILOS = {
  abierto: 'bg-kairos-50 border-kairos-200 text-kairos-800',
  curso: 'bg-white border-kairos-200 text-kairos-800',
  completo: 'bg-green-50 border-green-300 text-green-800',
  cerrado: 'bg-gray-50 border-gray-300 text-gray-700',
};
const PUNTO = {
  abierto: 'bg-kairos-500 ring-4 ring-kairos-500/20',
  curso: 'bg-green-500',
  completo: 'bg-green-500',
  cerrado: 'bg-gray-500',
};

export default function EstadoIngreso({ examenId, ventana, puedeGestionar, onCambio, onAviso }) {
  const ahora = useAhora(ventana);
  const [trabajando, setTrabajando] = useState('');
  const [confirmarDeshacer, setConfirmarDeshacer] = useState(false);
  // "Terminar examen" y "Se termino por error": cada uno con su confirmacion.
  const [confirmar, setConfirmar] = useState('');
  const [verFaltantes, setVerFaltantes] = useState(false);

  if (!ventana) return null;

  const iniciado = Boolean(ventana.iniciado);
  const restante = ventana.fin_iso ? (Date.parse(ventana.fin_iso) - ahora) / 1000 : null;
  // El examen termina a la hora de inicio real + duracion (sin iniciar, a la hora programada +
  // duracion). Terminado, ya no se registran ingresos ni se cambia su estado.
  const terminado = Boolean(ventana.terminado) || (restante !== null && restante <= 0);
  // Prueba con la licenciada: "Iniciar examen" aparece recien a la hora programada.
  const inicioProgramado = ventana.inicio_iso ? Date.parse(ventana.inicio_iso) : null;
  const esHora = inicioProgramado === null || ahora >= inicioProgramado;
  const minutosParaInicio = inicioProgramado ? Math.ceil((inicioProgramado - ahora) / 60000) : 0;

  let tono = ventana.estado;
  let titulo = 'Ingreso abierto';
  let detalle = null;
  if (terminado) {
    tono = 'cerrado';
    titulo = 'Examen terminado';
    detalle = ventana.terminado_manual
      ? `Lo terminó ${ventana.terminado_por ?? 'un usuario'} a las ${ventana.fin}. Los que no entraron quedan como ausentes.`
      : `Terminó a las ${ventana.fin}.`;
  } else if (ventana.estado === 'cerrado') {
    titulo = 'Ingreso cerrado';
    detalle = `Lo cerró ${ventana.cerrado_por ?? 'un usuario'} a las ${ventana.cierre}. Quien llegue queda en la central de riesgos.`;
  } else if (ventana.estado === 'completo') {
    titulo = iniciado ? 'Examen en curso' : 'Ingreso completo';
    detalle = 'Ingresaron todos los habilitados.';
  } else if (!iniciado && !esHora) {
    detalle = `El examen empieza a las ${ventana.inicio}${minutosParaInicio <= 180 ? ` (en ${minutosParaInicio} min)` : ''}.`;
  } else if (!iniciado) {
    detalle = `Los ${ventana.duracion_examen} min del examen corren desde que toques Iniciar examen.`;
  } else if (iniciado) {
    tono = 'curso';
    titulo = 'Examen en curso';
    detalle = `Inició a las ${ventana.inicio_real}. Los que lleguen ahora entran como tardíos.`;
  }

  const avance = ventana.habilitados ? Math.min(100, Math.round((ventana.ingresados / ventana.habilitados) * 100)) : 0;

  async function llamar(peticion, texto) {
    setTrabajando(texto);
    try {
      const { data } = await peticion();
      // El cuadro ya muestra el cambio: no se agrega otro mensaje (pantalla menos cargada).
      onCambio(data.ventana);
      return true;
    } catch (err) {
      onAviso?.({ tipo: 'error', texto: primerError(err, 'No se pudo cambiar el estado del examen.') });
      return false;
    } finally {
      setTrabajando('');
    }
  }

  const accion = 'rounded-lg border bg-white px-3.5 py-2 text-xs font-semibold transition disabled:opacity-60';

  return (
    <div className={`mt-4 rounded-xl border px-4 py-3.5 ${ESTILOS[tono]}`} role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${PUNTO[tono]}`} aria-hidden="true" />
          {titulo}
        </div>
        {/* Reloj: cuanto falta para que termine el examen (desde "Iniciar examen"). */}
        {iniciado && !terminado && restante !== null && (
          <div className="text-right leading-none">
            <span
              className={`text-2xl font-bold tabular-nums tracking-wide ${
                terminado ? 'text-red-700' : restante <= 600 ? 'text-amber-700' : 'text-kairos-800'
              }`}
            >
              {terminado ? 'Terminó' : reloj(restante)}
            </span>
            <span className="mt-1 block text-[11px] text-gray-500">
              {terminado ? `a las ${ventana.fin}` : `quedan, termina a las ${ventana.fin}`}
            </span>
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full border border-black/5 bg-white/60">
          <div className="h-full rounded-full bg-kairos-gradient transition-all" style={{ width: `${avance}%` }} />
        </div>
        <span className="whitespace-nowrap text-sm font-bold">
          {ventana.ingresados} / {ventana.habilitados} ingresaron
        </span>
      </div>
      {(detalle || ventana.tardios > 0) && (
        <p className="mt-2 text-xs leading-relaxed opacity-90">
          {detalle}
          {ventana.tardios > 0 && `${detalle ? ' ' : ''}${ventana.tardios} ${ventana.tardios === 1 ? 'tardío registrado' : 'tardíos registrados'}.`}
        </p>
      )}

      {puedeGestionar && (
        <>
          {!iniciado && esHora && !terminado && (
            <button
              type="button"
              disabled={Boolean(trabajando)}
              onClick={() => llamar(() => api.post(`/control-ingreso/examenes/${examenId}/iniciar`), 'iniciar')}
              className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-lg bg-exito px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M7 4.5v15l13-7.5z" />
              </svg>
              {trabajando === 'iniciar' ? 'Iniciando...' : 'Iniciar examen'}
            </button>
          )}

          {/* Acciones: botones pequenos, separados y con aire. */}
          {(ventana.faltan > 0 || !terminado || ventana.puede_reanudar) && !confirmar && !confirmarDeshacer && (
          <div className="mt-3 flex flex-wrap items-center gap-2.5 border-t border-black/5 pt-3">
            {ventana.faltan > 0 && (
              <button type="button" onClick={() => setVerFaltantes(true)} className={`${accion} border-kairos-200 text-kairos-700 hover:bg-kairos-50`}>
                Ver quiénes faltan ({ventana.faltan})
              </button>
            )}
            {iniciado && !terminado && (
              <button
                type="button"
                onClick={() => setConfirmarDeshacer(true)}
                className={`${accion} border-gray-300 text-gray-600 hover:bg-gray-50 sm:ml-auto`}
              >
                Se inició por error
              </button>
            )}
            {/* Terminar el examen antes de cumplir su duracion: accion de riesgo (rojo). */}
            {iniciado && !terminado && (
              <button
                type="button"
                onClick={() => setConfirmar('terminar')}
                className={`${accion} border-red-500 text-red-700 hover:bg-red-50`}
              >
                Terminar examen
              </button>
            )}
            {terminado && ventana.puede_reanudar && (
              <button
                type="button"
                onClick={() => setConfirmar('reanudar')}
                className={`${accion} border-gray-300 text-gray-600 hover:bg-gray-50 sm:ml-auto`}
              >
                Se terminó por error
              </button>
            )}
          </div>
          )}

          {/* Confirmacion de "Terminar examen" en su propio recuadro. */}
          {confirmar === 'terminar' && iniciado && !terminado && (
            <div className="mt-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3">
              <p className="text-sm font-semibold text-red-800">¿Terminar el examen ahora?</p>
              <p className="mt-0.5 text-xs text-red-700">
                Ya no se podrán registrar ingresos{ventana.faltan > 0 ? ` y los ${ventana.faltan} que no entraron quedan como ausentes` : ''}.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmar('')}
                  className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
                >
                  No, seguir
                </button>
                <button
                  type="button"
                  disabled={Boolean(trabajando)}
                  onClick={async () => {
                    await llamar(() => api.post(`/control-ingreso/examenes/${examenId}/terminar`), 'terminar');
                    setConfirmar('');
                  }}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {trabajando === 'terminar' ? 'Terminando...' : 'Sí, terminar'}
                </button>
              </div>
            </div>
          )}

          {/* Confirmacion de "Se termino por error": el examen vuelve a quedar en curso. */}
          {confirmar === 'reanudar' && terminado && ventana.puede_reanudar && (
            <div className="mt-3 rounded-lg border border-gray-300 bg-gray-50 px-4 py-3">
              <p className="text-sm font-semibold text-gray-800">¿Reanudar el examen?</p>
              <p className="mt-0.5 text-xs text-gray-600">Vuelve a quedar en curso hasta que se cumpla su duración.</p>
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmar('')}
                  className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
                >
                  No
                </button>
                <button
                  type="button"
                  disabled={Boolean(trabajando)}
                  onClick={async () => {
                    await llamar(() => api.post(`/control-ingreso/examenes/${examenId}/reanudar`), 'reanudar');
                    setConfirmar('');
                  }}
                  className="bg-exito rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {trabajando === 'reanudar' ? 'Reanudando...' : 'Sí, reanudar'}
                </button>
              </div>
            </div>
          )}

          {/* Confirmacion de "Deshacer inicio" en su propio recuadro. */}
          {iniciado && !terminado && confirmarDeshacer && (
            <div className="mt-3 rounded-lg border border-gray-300 bg-gray-50 px-4 py-3">
              <p className="text-sm font-semibold text-gray-800">¿Quitar el inicio del examen?</p>
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmarDeshacer(false)}
                  className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
                >
                  No, seguir
                </button>
                <button
                  type="button"
                  disabled={Boolean(trabajando)}
                  onClick={async () => {
                    await llamar(() => api.post(`/control-ingreso/examenes/${examenId}/deshacer-inicio`), 'deshacer');
                    setConfirmarDeshacer(false);
                  }}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {trabajando === 'deshacer' ? 'Quitando...' : 'Sí, quitar'}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {verFaltantes && <VentanaFaltantes examenId={examenId} ventana={ventana} onSalir={() => setVerFaltantes(false)} />}
    </div>
  );
}

// Lista de habilitados que todavia no ingresaron ("Ver quienes faltan").
function VentanaFaltantes({ examenId, ventana, onSalir }) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get(`/control-ingreso/examenes/${examenId}/faltantes`)
      .then((res) => setLista(res.data))
      .catch((err) => setError(primerError(err, 'No se pudo cargar la lista.')));
  }, [examenId]);

  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && onSalir();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onSalir]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onSalir()}
    >
      <div role="dialog" aria-modal="true" className="w-full max-w-md overflow-hidden rounded-2xl bg-white text-gray-800 shadow-2xl">
        <div className="px-5 py-4 font-bold bg-kairos-50 text-kairos-800">Aún no ingresaron ({ventana.faltan})</div>
        <div className="px-5 py-4 text-sm">
          {error && <p className="text-red-600">{error}</p>}
          {!error && lista === null && <p className="text-gray-400">Cargando...</p>}
          {lista && lista.length > 0 && (
            <div className="max-h-64 overflow-y-auto rounded-lg bg-gray-50 px-3 py-2">
              {lista.map((e) => (
                <div key={e.codigo} className="flex justify-between gap-3 py-1 text-[13px]">
                  <span className="min-w-0 break-words">{e.nombre}</span>
                  <span className="shrink-0 text-gray-500">{e.codigo}</span>
                </div>
              ))}
            </div>
          )}
          {lista && lista.length === 0 && <p className="text-gray-500">Ingresaron todos los habilitados.</p>}
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={onSalir} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
