import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../../api/client';
import { useAuth } from '../../api/AuthContext';
import { primerError } from '../../api/errores';
import Encabezado from '../../components/Encabezado';
import Aviso from '../../components/Aviso';
import { ReporteIcon } from '../../components/Iconos';
import { tarjeta } from '../../components/Sprint3';
import { BarraAsistencia, Cifra } from './ReporteExamen';

// Observacion de la licenciada: hay que diferenciar el REPORTE DE EXAMEN (de un examen ya
// rendido, se elige de la lista) del reporte del EXAMEN EN CURSO o MONITOREO. Aqui aparecen
// directo los examenes de hoy (primero el que esta en curso), sin volver a elegirlo desde
// Examenes, y los datos se actualizan solos cada pocos segundos: cuanto falta para que termine,
// quienes ingresaron, quienes faltan, tardios e incidencias de la central de riesgos.

const ACTUALIZAR_CADA_MS = 15000;

const ESTADOS = {
  curso: { texto: 'En curso', clase: 'bg-green-600 text-white' },
  espera: { texto: 'Por iniciar', clase: 'bg-amber-100 text-amber-800' },
  fin: { texto: 'Terminado', clase: 'bg-gray-200 text-gray-700' },
};
const estadoDe = (e) => (e.terminado ? 'fin' : e.iniciado ? 'curso' : 'espera');

function reloj(segundos) {
  const s = Math.max(0, Math.floor(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// Reloj del servidor (corrige la diferencia con el reloj del celular).
function useAhora(ahoraIso) {
  const desfase = useMemo(() => (ahoraIso ? Date.parse(ahoraIso) - Date.now() : 0), [ahoraIso]);
  const [ahora, setAhora] = useState(() => Date.now() + desfase);
  useEffect(() => {
    setAhora(Date.now() + desfase);
    const t = setInterval(() => setAhora(Date.now() + desfase), 1000);
    return () => clearInterval(t);
  }, [desfase]);
  return ahora;
}

function TarjetaExamen({ examen, elegido, onElegir }) {
  const est = ESTADOS[estadoDe(examen)];
  return (
    <button
      type="button"
      onClick={onElegir}
      aria-pressed={elegido}
      className={`flex h-full w-full flex-col rounded-xl border-2 px-4 py-3 text-left transition ${
        elegido ? 'border-kairos-500 bg-kairos-50/60' : 'border-gray-200 bg-white hover:border-kairos-300'
      }`}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 break-words text-sm font-semibold text-gray-800">
          {examen.tipo ? `${examen.tipo} de ` : ''}
          {examen.asignatura}
        </span>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${est.clase}`}>{est.texto}</span>
      </span>
      <span className="mt-1 block break-words text-xs text-gray-500">
        De {examen.hora} a {examen.fin}, {examen.ambiente}
      </span>
      <span className="mt-1 block text-xs text-gray-600">
        Ingresaron <b>{examen.ingresados}</b> de {examen.habilitados}
      </span>
    </button>
  );
}

// Los examenes de hoy en UNA sola fila que se desliza a la izquierda o a la derecha (con las
// flechas, con el dedo en el celular o con la rueda del mouse), asi no se acumulan en varias filas.
function Deslizador({ examenes, examenId, onElegir }) {
  const fila = useRef(null);
  const [extremos, setExtremos] = useState({ inicio: true, fin: true });

  const medir = useCallback(() => {
    const f = fila.current;
    if (!f) return;
    setExtremos({ inicio: f.scrollLeft <= 4, fin: f.scrollLeft + f.clientWidth >= f.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [medir, examenes.length]);

  // El examen elegido queda a la vista.
  useEffect(() => {
    const f = fila.current;
    const el = f?.querySelector(`[data-examen="${examenId}"]`);
    if (!el) return;
    // Solo se mueve la fila (no la pagina).
    if (el.offsetLeft < f.scrollLeft || el.offsetLeft + el.offsetWidth > f.scrollLeft + f.clientWidth) {
      f.scrollTo({ left: Math.max(0, el.offsetLeft - 8), behavior: 'smooth' });
    }
  }, [examenId, examenes.length]);

  function mover(sentido) {
    const f = fila.current;
    if (f) f.scrollBy({ left: sentido * Math.max(260, f.clientWidth * 0.8), behavior: 'smooth' });
  }

  const flecha = (sentido, oculta) => (
    <button
      type="button"
      onClick={() => mover(sentido)}
      disabled={oculta}
      aria-label={sentido < 0 ? 'Exámenes anteriores' : 'Exámenes siguientes'}
      className={`absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 shadow-md transition hover:bg-gray-50 sm:flex ${
        sentido < 0 ? '-left-3' : '-right-3'
      } ${oculta ? 'pointer-events-none opacity-0' : ''}`}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={sentido < 0 ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'} />
      </svg>
    </button>
  );

  return (
    <div className="relative mb-5">
      {flecha(-1, extremos.inicio)}
      <div
        ref={fila}
        onScroll={medir}
        className="deslizador relative flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-2"
      >
        {examenes.map((e) => (
          <div key={e.id} data-examen={String(e.id)} className="w-[82%] shrink-0 snap-start sm:w-72">
            <TarjetaExamen examen={e} elegido={String(e.id) === examenId} onElegir={() => onElegir(e.id)} />
          </div>
        ))}
      </div>
      {flecha(1, extremos.fin)}
      {examenes.length > 1 && (
        <p className="mt-1 text-center text-[11px] text-gray-400">
          {examenes.length} exámenes hoy. Desliza a la izquierda o a la derecha para ver los demás.
        </p>
      )}
    </div>
  );
}

function Lista({ titulo, vacio, filas, render, extra }) {
  return (
    <div className={`${tarjeta} p-4`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-800">{titulo}</h3>
        {extra}
      </div>
      {filas.length ? (
        <ul className="divide-y divide-gray-100">{filas.map(render)}</ul>
      ) : (
        <p className="py-3 text-center text-xs text-gray-400">{vacio}</p>
      )}
    </div>
  );
}

export default function Monitoreo() {
  const { tiene, esAdministrador, rol } = useAuth();
  const verReporte = esAdministrador || ['administrador', 'docente'].includes(String(rol ?? '').toLowerCase());
  const [params, setParams] = useSearchParams();
  const [examenes, setExamenes] = useState(null);
  const [examenId, setExamenId] = useState(params.get('examen') ?? '');
  const [datos, setDatos] = useState(null);
  const [actualizado, setActualizado] = useState(null);
  const [error, setError] = useState('');
  const vigente = useRef(examenId);

  const cargarExamenes = useCallback(async () => {
    try {
      const { data } = await api.get('/monitoreo/examenes');
      setExamenes(data);
      // Sin examen elegido: el que esta en curso (o el primero de hoy).
      setExamenId((id) => id || (data[0] ? String(data[0].id) : ''));
    } catch (err) {
      setExamenes([]);
      setError(primerError(err, 'No se pudieron cargar los exámenes de hoy.'));
    }
  }, []);

  const cargar = useCallback(async (id) => {
    if (!id) return;
    try {
      const { data } = await api.get(`/monitoreo/examenes/${id}`);
      if (vigente.current !== id) return;
      setDatos(data);
      setActualizado(new Date());
      setError('');
    } catch (err) {
      if (vigente.current === id) setError(primerError(err, 'No se pudo actualizar el monitoreo.'));
    }
  }, []);

  useEffect(() => {
    cargarExamenes();
    const t = setInterval(cargarExamenes, 60000);
    return () => clearInterval(t);
  }, [cargarExamenes]);

  useEffect(() => {
    vigente.current = examenId;
    setDatos(null);
    if (!examenId) return undefined;
    cargar(examenId);
    const t = setInterval(() => cargar(examenId), ACTUALIZAR_CADA_MS);
    const alVolver = () => cargar(examenId);
    window.addEventListener('focus', alVolver);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', alVolver);
    };
  }, [examenId, cargar]);

  function elegir(id) {
    setExamenId(String(id));
    setParams({ examen: String(id) }, { replace: true });
  }

  const v = datos?.ventana;
  const ahora = useAhora(v?.ahora_iso);
  const restante = v?.fin_iso ? (Date.parse(v.fin_iso) - ahora) / 1000 : null;
  const terminado = Boolean(v?.terminado) || (v?.iniciado && restante !== null && restante <= 0);
  const r = datos?.resumen;
  const ex = datos?.examen;

  // Ultimos ingresos primero; incidencias primero las de riesgo alto sin registrar.
  const ultimos = datos ? [...datos.asistentes].reverse().slice(0, 8) : [];
  const riesgos = datos
    ? [...datos.intentos].sort((a, b) => Number(a.con_incidencia) - Number(b.con_incidencia) || (a.nivel === b.nivel ? b.n - a.n : a.nivel === 'Alto' ? -1 : 1)).slice(0, 8)
    : [];

  let estadoTexto = 'Por iniciar';
  let estadoDetalle = v ? `Programado a las ${v.inicio}. Los ${v.duracion_examen} min corren desde que se toque Iniciar examen.` : '';
  let estadoClase = 'border-amber-300 bg-amber-50 text-amber-900';
  if (v && terminado) {
    estadoTexto = 'Examen terminado';
    estadoDetalle = v.terminado_manual ? `Lo terminó ${v.terminado_por ?? 'un usuario'} a las ${v.fin}.` : `Terminó a las ${v.fin}.`;
    estadoClase = 'border-gray-300 bg-gray-50 text-gray-700';
  } else if (v?.iniciado) {
    estadoTexto = 'Examen en curso';
    estadoDetalle = `Inició a las ${v.inicio_real}${v.iniciado_por ? ` (${v.iniciado_por})` : ''} y termina a las ${v.fin}.`;
    estadoClase = 'border-green-300 bg-green-50 text-green-900';
  }

  return (
    <div className="max-w-6xl">
      <Encabezado
        icono={<ReporteIcon size={22} />}
        titulo="Monitoreo del examen en curso"
        descripcion="Lo que pasa ahora en los exámenes de hoy. Se actualiza solo, sin volver a elegir el examen."
      />
      <Aviso mensaje={error} tipo="error" onCerrar={() => setError('')} />

      {examenes === null ? (
        <p className="text-sm text-gray-500">Cargando exámenes de hoy...</p>
      ) : examenes.length === 0 ? (
        <div className={`${tarjeta} p-6 text-center text-sm text-gray-500`}>
          No hay exámenes programados para hoy que puedas controlar. Para un examen ya rendido usa{' '}
          {verReporte ? (
            <Link to="/reportes/examen" className="font-semibold text-kairos-700 hover:underline">Reporte de examen</Link>
          ) : (
            'Reporte de examen'
          )}
          .
        </div>
      ) : (
        <>
          <Deslizador examenes={examenes} examenId={examenId} onElegir={elegir} />

          {!datos ? (
            examenId && <p className="text-sm text-gray-500">Cargando monitoreo...</p>
          ) : (
            <>
              <div className={`mb-4 rounded-xl border px-4 py-3.5 ${estadoClase}`} role="status" aria-live="polite">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-xs font-medium opacity-80">
                      {ex.tipo ? `${ex.tipo} de ` : ''}
                      {ex.asignatura}, {ex.ambientes}
                    </p>
                    <p className="text-lg font-bold">{estadoTexto}</p>
                    <p className="text-xs opacity-90">{estadoDetalle}</p>
                  </div>
                  {v?.iniciado && !terminado && restante !== null && (
                    <div className="text-right">
                      <p className={`text-3xl font-bold tabular-nums ${restante <= 600 ? 'text-amber-700' : ''}`}>{reloj(restante)}</p>
                      <p className="text-xs opacity-80">de tiempo efectivo restante</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <Cifra titulo="Habilitados" valor={r.habilitados} />
                <Cifra titulo="Ingresaron" valor={r.asistentes} detalle={r.porcentaje_asistencia} tono="text-kairos-700" />
                <Cifra titulo="Faltan" valor={r.ausentes} tono="text-gray-700" />
                <Cifra titulo="Tardíos" valor={r.tardios} tono="text-amber-700" />
                <Cifra
                  titulo="Central de riesgos"
                  valor={r.intentos}
                  detalle={`Alto ${r.riesgo_alto}, medio ${r.riesgo_medio}`}
                  tono={r.riesgo_alto ? 'text-red-700' : 'text-gray-800'}
                />
                <Cifra titulo="Sin incidencia" valor={r.sin_incidencia} detalle={r.expulsados ? `Expulsados ${r.expulsados}` : null} tono={r.sin_incidencia ? 'text-red-700' : 'text-green-700'} />
              </div>
              <BarraAsistencia r={r} />

              <div className="grid gap-4 lg:grid-cols-3">
                <Lista
                  titulo={`Faltan ingresar (${datos.ausentes.length})`}
                  vacio="Ingresaron todos los habilitados."
                  filas={datos.ausentes}
                  render={(f) => (
                    <li key={f.codigo} className="py-2">
                      <p className="break-words text-sm text-gray-800">{f.nombre}</p>
                      <p className="text-xs text-gray-500">{f.codigo}</p>
                    </li>
                  )}
                />
                <Lista
                  titulo="Últimos ingresos"
                  vacio="Todavía no ingresó nadie."
                  filas={ultimos}
                  render={(f) => (
                    <li key={`${f.codigo}-${f.n}`} className="flex items-start justify-between gap-2 py-2">
                      <span className="min-w-0">
                        <span className="block break-words text-sm text-gray-800">{f.nombre}</span>
                        <span className="block text-xs text-gray-500">
                          {f.hora_ingreso}
                          {f.ambiente ? `, ${f.ambiente}` : ''}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          f.minutos_tarde > 0 ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-green-300 bg-green-50 text-green-700'
                        }`}
                      >
                        {f.llegada}
                      </span>
                    </li>
                  )}
                />
                <Lista
                  titulo={`Central de riesgos (${datos.intentos.length})`}
                  vacio="Sin intentos de ingreso indebido."
                  filas={riesgos}
                  extra={
                    tiene('control_ingreso.registrar') && r.sin_incidencia > 0 ? (
                      <Link to={`/incidencias/registrar?examen=${examenId}`} className="text-xs font-semibold text-kairos-700 hover:underline">
                        Registrar incidencias
                      </Link>
                    ) : null
                  }
                  render={(f) => (
                    <li key={f.n} className="py-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words text-sm text-gray-800">{f.nombre}</span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            f.nivel === 'Alto' ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {f.nivel}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500">
                        {f.hora}, {f.motivo}
                      </p>
                      <p className={`text-xs ${f.con_incidencia ? 'text-green-700' : 'font-semibold text-red-700'}`}>
                        {f.con_incidencia ? `${f.incidencia}${f.evidencias ? ` (${f.evidencias} ${f.evidencias === 1 ? 'evidencia' : 'evidencias'})` : ''}` : 'Sin incidencia'}
                      </p>
                    </li>
                  )}
                />
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-gray-400">
                  Actualizado a las {actualizado?.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}. Se actualiza cada 15 segundos.
                </p>
                <div className="flex flex-wrap gap-2">
                  {tiene('control_ingreso.registrar') && !terminado && (
                    <Link to={`/control-ingreso/registrar?examen=${examenId}`} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                      Ir a Control de ingreso
                    </Link>
                  )}
                  {verReporte && (
                    <Link to={`/reportes/examen?examen=${examenId}`} className="bg-exito rounded-lg px-4 py-2 text-sm font-medium text-white">
                      Reporte completo (PDF o Excel)
                    </Link>
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
