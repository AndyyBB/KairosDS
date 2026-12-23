import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../api/client';
import { primerError } from '../../api/errores';
import { CampoExamen, etiquetaExamen, useExamenes } from '../../components/Sprint3';
import MarcoReporte from './MarcoReporte';

// Prueba con la licenciada: REPORTE DE EXAMEN. Reporte completo de un examen: resumen general,
// asistentes (a tiempo / tardios), ausentes y central de riesgos (riesgo alto y medio, con o
// sin incidencia). En pantalla las tablas se ven por pestanas; el PDF y el Excel las traen todas.

export function Cifra({ titulo, valor, detalle, tono = 'text-gray-800' }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
      <p className="text-xs font-medium text-gray-500">{titulo}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${tono}`}>{valor}</p>
      {detalle && <p className="mt-0.5 text-xs text-gray-500">{detalle}</p>}
    </div>
  );
}

// Barra con la proporcion de a tiempo, tardios y ausentes sobre los habilitados.
export function BarraAsistencia({ r }) {
  const total = r.habilitados || 1;
  const partes = [
    { id: 'a', etiqueta: 'A tiempo', valor: r.a_tiempo, color: 'bg-kairos-500' },
    { id: 't', etiqueta: 'Tardíos', valor: r.tardios, color: 'bg-amber-500' },
    { id: 'u', etiqueta: 'Ausentes', valor: r.ausentes, color: 'bg-gray-300' },
  ];
  return (
    <div className="mb-5">
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
        {partes.map((p) => (p.valor > 0 ? <div key={p.id} className={p.color} style={{ width: `${(p.valor * 100) / total}%` }} /> : null))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600">
        {partes.map((p) => (
          <span key={p.id} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-sm ${p.color}`} />
            {p.etiqueta}: <b className="text-gray-800">{p.valor}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

const pill = (texto, clase) => <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${clase}`}>{texto}</span>;

export default function ReporteExamen() {
  const { examenes, cargando } = useExamenes('/reportes/examenes');
  const [examenId, setExamenId] = useState('');
  const examenIdActual = examenId;
  const [errorExamen, setErrorExamen] = useState('');
  const [error, setError] = useState('');
  const [generando, setGenerando] = useState(false);
  const [reporte, setReporte] = useState(null);
  // Desde Monitoreo se llega con ?examen=ID: el reporte se genera solo.
  const [params] = useSearchParams();
  const pedido = useRef(params.get('examen'));
  useEffect(() => {
    if (!pedido.current || cargando) return;
    const id = pedido.current;
    pedido.current = null;
    if (examenes.some((e) => String(e.id) === id)) {
      setExamenId(id);
      generar(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargando, examenes]);

  async function generar(idElegido) {
    setError('');
    const examenId = typeof idElegido === 'string' ? idElegido : examenIdActual;
    if (!examenId) {
      setErrorExamen('Seleccione un examen.');
      return;
    }
    setGenerando(true);
    try {
      const { data } = await api.get(`/reportes/examen/${examenId}`);
      const ex = data.examen;
      const r = data.resumen;
      // Central de riesgos: primero los de riesgo alto.
      const intentos = [...data.intentos].sort((a, b) => (a.nivel === b.nivel ? a.n - b.n : a.nivel === 'Alto' ? -1 : 1));
      const inicio = ex.inicio_real
        ? `Inicio del examen: ${ex.inicio_real}${ex.iniciado_por ? ` (${ex.iniciado_por})` : ''}`
        : 'No se tocó "Iniciar examen"';
      // "Terminar examen": se dio por terminado antes de cumplir su duracion.
      const termino = ex.terminado_por ? ` Terminado a las ${ex.fin} por ${ex.terminado_por}` : '';

      setReporte({
        titulo: 'Reporte de examen',
        subtitulo: `${ex.tipo ? `${ex.tipo} de ` : ''}${ex.asignatura}, ${ex.fecha} de ${ex.hora} a ${ex.fin} (${ex.duracion} min), ${ex.ambientes}`,
        filtros: [`Examen: ${etiquetaExamen(ex)}`],
        resumen: [
          `Docente: ${ex.docente ?? '—'}. ${inicio}.${termino ? `${termino}.` : ''}`,
          `Habilitados: ${r.habilitados}. Asistentes: ${r.asistentes} (${r.porcentaje_asistencia}), de ellos ${r.a_tiempo} a tiempo y ${r.tardios} tardíos. Ausentes: ${r.ausentes} (${r.porcentaje_ausentismo}).`,
          ...(r.primer_ingreso
            ? [`Ingreso: el primero a las ${r.primer_ingreso} y el último a las ${r.ultimo_ingreso}${r.duracion_ingreso !== null ? ` (duró ${r.duracion_ingreso} min)` : ''}.`]
            : []),
          `Central de riesgos: ${r.intentos} intentos (${r.riesgo_alto} de riesgo alto y ${r.riesgo_medio} de riesgo medio), ${r.con_incidencia} con incidencia y ${r.sin_incidencia} sin incidencia.`,
          ...(r.por_motivo.length ? [`Por motivo: ${r.por_motivo.map((m) => `${m.motivo} (${m.cantidad})`).join(', ')}`] : []),
          ...(r.expulsados ? [`Expulsados: ${r.expulsados}`] : []),
        ],
        generado: data.generado,
        panel: (
          <>
            <p className="mb-4 text-sm text-gray-600">
              Docente: <b className="text-gray-800">{ex.docente ?? '—'}</b>. {inicio}.{termino && `${termino}.`}
              {r.primer_ingreso && (
                <>
                  {' '}Ingreso de {r.primer_ingreso} a {r.ultimo_ingreso}
                  {r.duracion_ingreso !== null && ` (${r.duracion_ingreso} min)`}.
                </>
              )}
            </p>
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Cifra titulo="Habilitados" valor={r.habilitados} />
              <Cifra titulo="Asistentes" valor={r.asistentes} detalle={r.porcentaje_asistencia} tono="text-kairos-700" />
              <Cifra titulo="A tiempo" valor={r.a_tiempo} tono="text-green-700" />
              <Cifra titulo="Tardíos" valor={r.tardios} tono="text-amber-700" />
              <Cifra titulo="Ausentes" valor={r.ausentes} detalle={r.porcentaje_ausentismo} tono="text-gray-700" />
              <Cifra
                titulo="Central de riesgos"
                valor={r.intentos}
                detalle={`Alto ${r.riesgo_alto}, medio ${r.riesgo_medio}, sin incidencia ${r.sin_incidencia}`}
                tono={r.riesgo_alto ? 'text-red-700' : 'text-gray-800'}
              />
            </div>
            <BarraAsistencia r={r} />
          </>
        ),
        secciones: [
          {
            titulo: 'Asistentes',
            columnas: [
              { titulo: 'N.°', campo: 'n', numero: true },
              { titulo: 'Nombre completo', campo: 'nombre' },
              { titulo: 'Código', campo: 'codigo' },
              { titulo: 'Documento', campo: 'documento' },
              { titulo: 'Carrera', campo: 'carrera' },
              { titulo: 'Hora de ingreso', campo: 'hora_ingreso' },
              {
                titulo: 'Llegada',
                campo: 'llegada',
                celda: (f) =>
                  f.minutos_tarde > 0
                    ? pill(f.llegada, 'border-amber-300 bg-amber-50 text-amber-800')
                    : pill(f.llegada, 'border-green-300 bg-green-50 text-green-700'),
              },
              { titulo: 'Ambiente', campo: 'ambiente' },
              { titulo: 'Observación', campo: 'observacion', celda: (f) => (f.observacion ? <span className="text-red-700">{f.observacion}</span> : '—') },
            ],
            filas: data.asistentes,
            vacio: 'Ningún estudiante registró su ingreso a este examen.',
          },
          {
            titulo: 'Ausentes',
            columnas: [
              { titulo: 'N.°', campo: 'n', numero: true },
              { titulo: 'Nombre completo', campo: 'nombre' },
              { titulo: 'Código', campo: 'codigo' },
              { titulo: 'Documento', campo: 'documento' },
              { titulo: 'Carrera', campo: 'carrera' },
              { titulo: 'Correo institucional', campo: 'correo' },
            ],
            filas: data.ausentes,
            vacio: 'Todos los habilitados registraron su ingreso.',
            minimo: 'min-w-[720px]',
          },
          {
            titulo: 'Central de riesgos',
            columnas: [
              { titulo: 'Hora', campo: 'hora' },
              { titulo: 'Código / documento', campo: 'codigo' },
              { titulo: 'Estudiante', campo: 'nombre', celda: (f) => (f.nombre === 'Persona no registrada' ? <span className="font-medium text-red-700">{f.nombre}</span> : f.nombre) },
              { titulo: 'Motivo', campo: 'motivo' },
              {
                titulo: 'Riesgo',
                campo: 'nivel',
                celda: (f) => (f.nivel === 'Alto' ? pill('Alto', 'border-red-600 bg-red-600 text-white') : pill('Medio', 'border-amber-200 bg-amber-100 text-amber-800')),
              },
              {
                titulo: 'Incidencia',
                campo: 'incidencia',
                valor: (f) =>
                  `${f.descripcion ? `${f.incidencia}: ${f.descripcion}` : f.incidencia}${f.evidencias ? ` (${f.evidencias} ${f.evidencias === 1 ? 'evidencia' : 'evidencias'})` : ''}`,
                celda: (f) =>
                  f.con_incidencia ? (
                    <span className="text-green-700">
                      <b>{f.incidencia}</b>
                      {f.descripcion && <span className="block text-xs text-gray-600">{f.descripcion}</span>}
                      {f.evidencias > 0 && (
                        <span className="block text-xs text-kairos-700">
                          {f.evidencias} {f.evidencias === 1 ? 'evidencia' : 'evidencias'}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-gray-400">Sin incidencia</span>
                  ),
              },
              { titulo: 'Verificado por', campo: 'verificado_por' },
            ],
            filas: intentos,
            vacio: 'No hubo intentos de ingreso indebido en este examen.',
          },
        ],
        archivo: `Reporte_examen_${(ex.asignatura ?? 'examen').replace(/\s+/g, '_')}_${ex.fecha.replace(/\//g, '-')}`,
        hoja: 'Reporte de examen',
      });
    } catch (err) {
      setError(primerError(err, 'No se pudo generar el reporte.'));
    } finally {
      setGenerando(false);
    }
  }

  return (
    <MarcoReporte
      titulo="Reporte de examen"
      descripcion="Reporte completo del examen: asistencia a tiempo y tardía, ausentes e incidencias de la central de riesgos."
      filtros={
        <CampoExamen
          examenes={examenes}
          cargando={cargando}
          valor={examenId}
          onCambiar={(v) => {
            setExamenId(v);
            setErrorExamen('');
          }}
          error={errorExamen}
        />
      }
      onGenerar={generar}
      generando={generando}
      error={error}
      onCerrarError={() => setError('')}
      reporte={reporte}
    />
  );
}
