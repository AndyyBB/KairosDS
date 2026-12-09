import { useEffect, useMemo, useState } from 'react';
import api from '../../api/client';
import { primerError } from '../../api/errores';

// Ventana de ingreso del examen (Control de ingreso). El ingreso esta ABIERTO desde el dia del
// examen, se COMPLETA solo cuando ingresaron todos los habilitados y se puede CERRAR a mano
// ("cerrar la puerta"). Aqui tambien se elige que pasa con los que llegan despues de la hora de
// inicio: entran como tardios (con una incidencia) o no entran.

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

const minutosTexto = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);

const ESTILOS = {
  abierto: 'bg-kairos-50 border-kairos-200 text-kairos-800',
  tarde: 'bg-amber-50 border-amber-300 text-amber-900',
  bloqueado: 'bg-red-50 border-red-300 text-red-800',
  completo: 'bg-green-50 border-green-300 text-green-800',
  cerrado: 'bg-gray-50 border-gray-300 text-gray-700',
};
const PUNTO = {
  abierto: 'bg-kairos-500 ring-4 ring-kairos-500/20',
  tarde: 'bg-amber-600',
  bloqueado: 'bg-red-600',
  completo: 'bg-green-500',
  cerrado: 'bg-gray-500',
};

export default function EstadoIngreso({ examenId, ventana, puedeGestionar, onCambio, onAviso }) {
  const ahora = useAhora(ventana);
  const [trabajando, setTrabajando] = useState('');
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const [verFaltantes, setVerFaltantes] = useState(false);

  if (!ventana) return null;

  const inicio = Date.parse(ventana.inicio_iso);
  const iniciado = ahora >= inicio;
  const minutosDesdeInicio = Math.floor((ahora - inicio) / 60000);
  const minutosParaInicio = Math.ceil((inicio - ahora) / 60000);
  const abierto = ventana.estado === 'abierto';

  // Color y textos segun el estado del ingreso y la hora.
  let tono = ventana.estado;
  let titulo = 'Ingreso abierto';
  let detalle;
  if (ventana.estado === 'completo') {
    titulo = 'Ingreso completo';
    detalle = (
      <>
        Ingresaron <b>todos los habilitados</b>. El ingreso se cerró solo a las {ventana.cierre}.
      </>
    );
  } else if (ventana.estado === 'cerrado') {
    titulo = 'Ingreso cerrado';
    detalle = (
      <>
        Lo cerró {ventana.cerrado_por ? <b>{ventana.cerrado_por}</b> : 'un usuario'} a las {ventana.cierre}. Quien llegue queda en
        la central de riesgos.
      </>
    );
  } else if (!iniciado) {
    detalle = (
      <>
        El examen empieza a las {ventana.inicio}
        {minutosParaInicio <= 180 && (
          <>
            {' '}· <b>en {minutosTexto(Math.max(1, minutosParaInicio))}</b>
          </>
        )}
        .
      </>
    );
  } else if (ventana.permitir_tardios) {
    tono = 'tarde';
    titulo = `Examen iniciado hace ${minutosTexto(Math.max(0, minutosDesdeInicio))}`;
    detalle = (
      <>
        Los que lleguen ahora <b>entran como tardíos</b> y queda una incidencia en la central de riesgos.
      </>
    );
  } else {
    tono = 'bloqueado';
    titulo = `Ingreso cerrado: el examen empezó a las ${ventana.inicio}`;
    detalle = 'Se eligió no permitir el ingreso después de la hora de inicio.';
  }

  const avance = ventana.habilitados ? Math.min(100, Math.round((ventana.ingresados / ventana.habilitados) * 100)) : 0;
  // Lapso de ingreso: desde el primer ingreso; en vivo mientras esta abierto.
  const lapso = abierto && ventana.primer_ingreso_iso
    ? `Tiempo de ingreso: ${reloj((ahora - Date.parse(ventana.primer_ingreso_iso)) / 1000)} · desde las ${ventana.primer_ingreso} (primer ingreso)`
    : !abierto && ventana.duracion_min !== null && ventana.primer_ingreso
      ? `El ingreso duró ${ventana.duracion_min < 1 ? 'menos de 1 min' : minutosTexto(ventana.duracion_min)} (${ventana.primer_ingreso} a ${ventana.cierre})`
      : null;

  async function llamar(peticion, texto) {
    setTrabajando(texto);
    try {
      const { data } = await peticion();
      onCambio(data.ventana);
      onAviso?.({ tipo: 'exito', texto: data.message });
      return true;
    } catch (err) {
      onAviso?.({ tipo: 'error', texto: primerError(err, 'No se pudo cambiar el estado del ingreso.') });
      return false;
    } finally {
      setTrabajando('');
    }
  }

  const cambiarTardios = (permitir) => {
    if (permitir === ventana.permitir_tardios || trabajando) return;
    llamar(() => api.patch(`/control-ingreso/examenes/${examenId}/tardios`, { permitir }), 'tardios');
  };

  return (
    <div className={`mt-4 rounded-xl border px-4 py-3 ${ESTILOS[tono]}`} role="status" aria-live="polite">
      <div className="flex items-center gap-2 font-semibold text-sm">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${PUNTO[tono]}`} aria-hidden="true" />
        {titulo}
      </div>
      <p className="mt-0.5 text-[13px] leading-snug">{detalle}</p>

      <div className="mt-2.5 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/60 border border-black/5">
          <div className="h-full rounded-full bg-kairos-gradient transition-all" style={{ width: `${avance}%` }} />
        </div>
        <span className="whitespace-nowrap text-sm font-bold">
          {ventana.ingresados} / {ventana.habilitados} ingresaron
        </span>
      </div>
      {(lapso || ventana.tardios > 0) && (
        <p className="mt-1.5 text-xs opacity-90">
          {lapso}
          {lapso && ventana.tardios > 0 && ' · '}
          {ventana.tardios > 0 && `${ventana.tardios} ${ventana.tardios === 1 ? 'tardío' : 'tardíos'}`}
        </p>
      )}

      {puedeGestionar && (
        <>
          {/* Que pasa con los que llegan despues de la hora de inicio (se puede cambiar siempre). */}
          <p className="mt-3 text-[11px] font-bold uppercase tracking-wide opacity-80">Si llegan después del inicio</p>
          <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg border border-black/5 bg-white/60 p-1" role="radiogroup" aria-label="Si llegan después del inicio">
            {[
              [true, 'Permitir · queda incidencia'],
              [false, 'No permitir'],
            ].map(([valor, texto]) => {
              const activo = ventana.permitir_tardios === valor;
              return (
                <button
                  key={texto}
                  type="button"
                  role="radio"
                  aria-checked={activo}
                  disabled={Boolean(trabajando)}
                  onClick={() => cambiarTardios(valor)}
                  className={`rounded-md px-2 py-1.5 text-xs leading-tight transition ${
                    activo
                      ? `bg-white font-bold shadow-sm ${valor ? 'text-kairos-800' : 'text-red-700'}`
                      : 'text-gray-600 hover:bg-white'
                  }`}
                >
                  {texto}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {abierto && (
              <button
                type="button"
                onClick={() => setConfirmarCierre(true)}
                disabled={Boolean(trabajando)}
                className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                Cerrar ingreso
              </button>
            )}
            {ventana.estado === 'cerrado' && (
              <button
                type="button"
                disabled={Boolean(trabajando)}
                onClick={() => llamar(() => api.post(`/control-ingreso/examenes/${examenId}/reabrir-ingreso`), 'reabrir')}
                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                {trabajando === 'reabrir' ? 'Reabriendo...' : 'Reabrir ingreso'}
              </button>
            )}
            {ventana.faltan > 0 && (
              <button
                type="button"
                onClick={() => setVerFaltantes(true)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Ver quiénes faltan ({ventana.faltan})
              </button>
            )}
          </div>
        </>
      )}

      {confirmarCierre && (
        <VentanaFaltantes
          examenId={examenId}
          cerrar
          ventana={ventana}
          trabajando={trabajando === 'cerrar'}
          onConfirmar={async () => {
            if (await llamar(() => api.post(`/control-ingreso/examenes/${examenId}/cerrar-ingreso`), 'cerrar')) setConfirmarCierre(false);
          }}
          onSalir={() => setConfirmarCierre(false)}
        />
      )}
      {verFaltantes && <VentanaFaltantes examenId={examenId} ventana={ventana} onSalir={() => setVerFaltantes(false)} />}
    </div>
  );
}

// Lista de habilitados que todavia no ingresaron. Con "cerrar", tambien confirma el cierre.
function VentanaFaltantes({ examenId, ventana, cerrar = false, trabajando = false, onConfirmar, onSalir }) {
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
        <div className={`px-5 py-4 font-bold ${cerrar ? 'bg-red-50 text-red-800' : 'bg-kairos-50 text-kairos-800'}`}>
          {cerrar ? '¿Cerrar el ingreso?' : `Aún no ingresaron (${ventana.faltan})`}
        </div>
        <div className="px-5 py-4 text-sm">
          {cerrar && (
            <p className="mb-3 leading-relaxed text-gray-700">
              Ingresaron <b>{ventana.ingresados} de {ventana.habilitados}</b> habilitados. Después de cerrar, nadie más podrá
              registrar su ingreso a este examen y cada intento quedará en la central de riesgos como <b>&quot;Ingreso cerrado&quot;</b>.
              Se puede reabrir después.
            </p>
          )}
          {error && <p className="text-red-600">{error}</p>}
          {!error && lista === null && <p className="text-gray-400">Cargando...</p>}
          {lista && lista.length > 0 && (
            <div className="max-h-64 overflow-y-auto rounded-lg bg-gray-50 px-3 py-2">
              {cerrar && <p className="mb-1 text-[11px] font-bold uppercase text-gray-500">Aún no ingresaron ({lista.length})</p>}
              {lista.map((e) => (
                <div key={e.codigo} className="flex justify-between gap-3 py-1 text-[13px]">
                  <span className="truncate">{e.nombre}</span>
                  <span className="shrink-0 text-gray-500">{e.codigo}</span>
                </div>
              ))}
            </div>
          )}
          {lista && lista.length === 0 && <p className="text-gray-500">Ingresaron todos los habilitados.</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={onSalir} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
              {cerrar ? 'Cancelar' : 'Cerrar'}
            </button>
            {cerrar && (
              <button
                type="button"
                onClick={onConfirmar}
                disabled={trabajando}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {trabajando ? 'Cerrando...' : 'Cerrar ingreso'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
