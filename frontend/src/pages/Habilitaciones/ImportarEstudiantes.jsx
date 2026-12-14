import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import readXlsxFile from 'read-excel-file/browser';
import api from '../../api/client';
import { primerError } from '../../api/errores';
import { fechaDMA, horaHM } from '../../api/formato';
import Aviso from '../../components/Aviso';
import Encabezado from '../../components/Encabezado';
import Paginacion from '../../components/Paginacion';
import { AlertaIcon, CheckIcon } from '../../components/Iconos';
import { convertir, detectarEnLibro, leerCsv, letraColumna, textoCelda } from './planilla';

// Presentacion final: "Importar lista de estudiantes" (reemplaza a "Enviar invitaciones").
// Se elige un examen y se sube la planilla del docente TAL COMO LA TIENE (.xlsx o .csv): el
// sistema busca la fila de titulos, reconoce las columnas (codigo SIS, nombre, CI, correo,
// carrera) y muestra como las entendio; el usuario puede corregirlo antes de revisar.
// Solo el codigo universitario y el nombre son obligatorios. Antes de guardar, el sistema
// revisa todas las filas y muestra una vista previa:
// - Si alguna fila tiene un error, no se importa nada (hay que corregir la planilla).
// - Los estudiantes nuevos quedan registrados, inscritos y habilitados en el examen.
// - Los que ya estan registrados con los MISMOS datos (por ejemplo, la lista de otro examen)
//   no se vuelven a registrar: se inscriben y habilitan en este examen.
// - Los que coinciden con un registrado pero con datos distintos son duplicados: no se
//   importan y quedan como incidencia en la central de riesgos del examen.

const POR_PAGINA = 20;
// Presentacion final: un estudiante ya registrado con los mismos datos se inscribe y habilita
// (no es duplicado). Es duplicado solo si sus datos no coinciden con los del registrado.
const MAX_MB = 5;

function UploadIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m17 8-5-5-5 5" />
      <path d="M12 3v12" />
    </svg>
  );
}

function ExcelIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="m9 13 4 5M13 13l-4 5" />
    </svg>
  );
}

// Lee el archivo (.xlsx con todas sus hojas, o .csv) y devuelve [{ sheet, data }].
async function leerArchivo(archivo) {
  if (/\.csv$/i.test(archivo.name)) {
    return [{ sheet: archivo.name, data: leerCsv(await archivo.text()) }];
  }
  let hojas;
  try {
    hojas = await readXlsxFile(archivo);
  } catch {
    throw new Error('No se pudo leer el archivo. Verifica que sea un archivo de Excel (.xlsx) válido.');
  }
  hojas = (hojas ?? []).filter((h) => h.data?.some((f) => f?.some((c) => textoCelda(c) !== '')));
  if (!hojas.length) throw new Error('El archivo está vacío.');
  return hojas;
}

export default function ImportarEstudiantes() {
  const { examenId } = useParams();
  const navigate = useNavigate();
  const [examenes, setExamenes] = useState([]);
  const [cargado, setCargado] = useState(false);
  const [error, setError] = useState('');
  // Ventana de advertencia cuando el examen elegido ya no admite la importacion.
  const [bloqueo, setBloqueo] = useState(null); // { examen, mensaje }

  // Examenes no finalizados ni cancelados. Solo los PROGRAMADOS (que todavia no empezaron)
  // admiten la importacion; los que estan en curso se muestran pero no se pueden elegir.
  const cargarExamenes = useCallback(() => {
    api
      .get('/examenes', { params: { per_page: 100, gestion: 'editar' } }) // solo los examenes propios o compartidos
      .then((res) => {
        const lista = (res.data.data ?? res.data).filter((ex) => !['finalizado', 'cancelado'].includes(estadoDe(ex)));
        lista.sort((a, b) => `${a.fecha} ${a.hora_inicio}`.localeCompare(`${b.fecha} ${b.hora_inicio}`));
        setExamenes(lista);
      })
      .catch((err) => setError(primerError(err, 'No se pudo cargar la lista de exámenes.')))
      .finally(() => setCargado(true));
  }, []);

  useEffect(() => {
    cargarExamenes();
  }, [cargarExamenes]);

  const seleccionado = examenes.find((ex) => String(ex.id) === String(examenId));

  // Si se entra con la direccion de un examen que ya empezo, se muestra la advertencia.
  useEffect(() => {
    if (examenId && seleccionado && estadoDe(seleccionado) !== 'programado') {
      setBloqueo({ examen: seleccionado, mensaje: null });
      navigate('/examenes/importar', { replace: true });
    }
  }, [examenId, seleccionado, navigate]);

  function elegirExamen(id) {
    const ex = examenes.find((e) => String(e.id) === String(id));
    if (ex && estadoDe(ex) !== 'programado') {
      setBloqueo({ examen: ex, mensaje: null });
      return;
    }
    navigate(id ? `/examenes/importar/${id}` : '/examenes/importar');
  }

  // El servidor rechazo la importacion porque el examen ya no esta programado
  // (por ejemplo, empezo mientras se revisaba el archivo).
  const noProgramado = useCallback(
    (datos) => {
      const ex = examenes.find((e) => String(e.id) === String(examenId));
      setBloqueo({ examen: ex ? { ...ex, estado_actual: datos.estado } : { estado_actual: datos.estado }, mensaje: datos.message });
      navigate('/examenes/importar', { replace: true });
      cargarExamenes();
    },
    [examenes, examenId, navigate, cargarExamenes]
  );

  const etiqueta = (ex) =>
    `${ex.tipo_nombre ? `${ex.tipo_nombre} · ` : ''}${ex.materia?.nombre} — ${fechaDMA(ex.fecha)} ${horaHM(ex.hora_inicio)} — ${
      ex.ambientes?.length ? ex.ambientes.map((a) => a.nombre).join(', ') : ex.ambiente?.nombre ?? ''
    }`;

  async function descargarPlantilla() {
    try {
      const res = await api.get('/importacion/plantilla', { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'plantilla_importar_estudiantes.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('No se pudo descargar la plantilla.');
    }
  }

  return (
    <div className="max-w-6xl">
      <Encabezado
        icono={<UploadIcon />}
        titulo="Importar lista de estudiantes"
        descripcion="Sube la planilla del docente: los estudiantes quedan inscritos y habilitados en el examen."
      />
      <Aviso mensaje={error} tipo="error" onCerrar={() => setError('')} />

      <Paso numero={1} titulo="Examen" ayuda="Solo exámenes programados">
        <select
          id="examen-importar"
          aria-label="Examen"
          className="input"
          value={examenId ?? ''}
          onChange={(e) => elegirExamen(e.target.value)}
        >
          <option value="">Seleccione un examen</option>
          {examenes.map((ex) => (
            <option key={ex.id} value={String(ex.id)}>
              {etiqueta(ex)}
              {estadoDe(ex) !== 'programado' ? ` — ${estadoDe(ex)} (no se puede importar)` : ''}
            </option>
          ))}
        </select>
      </Paso>

      {examenId && cargado && (!seleccionado || estadoDe(seleccionado) === 'programado') ? (
        <PanelImportar
          key={examenId}
          examenId={examenId}
          examen={seleccionado}
          onNoProgramado={noProgramado}
          onPlantilla={descargarPlantilla}
        />
      ) : (
        <Paso numero={2} titulo="Planilla" apagado>
          <ZonaArchivo deshabilitado />
        </Paso>
      )}

      {bloqueo && <VentanaExamenIniciado bloqueo={bloqueo} etiqueta={etiqueta} onCerrar={() => setBloqueo(null)} />}
    </div>
  );
}

// Tarjeta de cada paso de la pantalla (1 Examen, 2 Planilla, 3 Revisar e importar).
function Paso({ numero, titulo, ayuda, accion, apagado = false, children }) {
  return (
    <section className={`bg-white rounded-2xl border border-kairos-100/70 shadow-md p-5 mb-4 ${apagado ? 'opacity-60' : ''}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-kairos-gradient text-xs font-bold text-white">
            {numero}
          </span>
          <h2 className="text-base font-semibold text-gray-800">{titulo}</h2>
          {ayuda && <span className="hidden sm:inline text-xs text-gray-400">· {ayuda}</span>}
        </div>
        {accion}
      </div>
      {children}
    </section>
  );
}

// Zona para soltar o elegir la planilla.
function ZonaArchivo({ deshabilitado = false, trabajando = '', onElegir, onSoltar }) {
  const [encima, setEncima] = useState(false);
  const activa = !deshabilitado && !trabajando;
  return (
    <div
      role="button"
      tabIndex={activa ? 0 : -1}
      aria-disabled={!activa}
      onClick={() => activa && onElegir?.()}
      onKeyDown={(e) => activa && (e.key === 'Enter' || e.key === ' ') && onElegir?.()}
      onDragOver={(e) => {
        e.preventDefault();
        if (activa) setEncima(true);
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={(e) => {
        e.preventDefault();
        setEncima(false);
        if (activa) onSoltar?.(e.dataTransfer.files?.[0]);
      }}
      className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
        !activa
          ? 'cursor-not-allowed border-gray-200 bg-gray-50'
          : encima
            ? 'cursor-pointer border-kairos-500 bg-kairos-50'
            : 'cursor-pointer border-kairos-200 hover:bg-kairos-50'
      }`}
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-kairos-50 text-kairos-600">
        {trabajando ? <Girando /> : <UploadIcon size={24} />}
      </span>
      <span className="text-sm font-medium text-gray-800">
        {deshabilitado ? 'Primero elige el examen' : trabajando || 'Arrastra la planilla aquí o haz clic para elegirla'}
      </span>
      {!trabajando && <span className="text-xs text-gray-400">Excel (.xlsx) o CSV, con el formato del docente</span>}
    </div>
  );
}

function Girando() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" className="animate-spin" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// Estado real del examen (el que calcula el servidor segun la fecha y hora).
function estadoDe(ex) {
  return ex?.estado_actual ?? ex?.estado ?? '';
}

// Ventana de advertencia: el examen ya empezo (o termino) y no se le puede importar la lista.
function VentanaExamenIniciado({ bloqueo, etiqueta, onCerrar }) {
  const ex = bloqueo.examen ?? {};
  const estado = estadoDe(ex) || 'en curso';

  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onCerrar]);

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/40 p-3 overflow-y-auto" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="titulo-bloqueo" className="w-full max-w-lg rounded-2xl bg-white shadow-2xl my-6">
        <div className="flex items-start justify-between gap-3 rounded-t-2xl bg-amber-100 px-5 py-4 text-amber-900">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0"><AlertaIcon size={24} /></span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide opacity-90">Advertencia</p>
              <h2 id="titulo-bloqueo" className="text-lg font-bold">No se puede importar la lista</h2>
            </div>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="text-xl leading-none opacity-80 hover:opacity-100">✕</button>
        </div>
        <div className="px-5 py-4 text-sm text-gray-700">
          <p>
            El examen está <strong>{estado}</strong>. La lista de estudiantes solo se puede importar a exámenes
            <strong> programados</strong>, antes de que empiecen: una vez que el examen empieza, la inscripción queda cerrada.
          </p>
          {ex.materia && (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
              <p className="text-xs font-semibold uppercase tracking-wide">Examen elegido</p>
              <p className="mt-0.5">{etiqueta(ex)}</p>
            </div>
          )}
        </div>
        <div className="flex justify-end border-t border-gray-100 px-5 py-3">
          <button type="button" onClick={onCerrar} autoFocus className="rounded-lg bg-kairos-gradient px-5 py-2 text-sm font-medium text-white shadow-sm hover:opacity-95">
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}

// Presentacion final: archivo leido. Muestra el nombre, cuantos estudiantes tiene y, en pequeno,
// como se reconocieron las columnas (solo informativo: la importacion no pide nada mas).
function ArchivoLeido({ archivo, hojas, config, carreraNombre, omitidas, total, onCambiar }) {
  const datos = hojas[config.hoja]?.data ?? [];
  const c = config.columnas;
  const titulos = config.filaTitulos >= 0 ? datos[config.filaTitulos] ?? [] : [];
  const nombreColumna = (k) => {
    if (c[k] === undefined || c[k] === '') return null;
    return textoCelda(titulos[Number(c[k])]) || `columna ${letraColumna(Number(c[k]))}`;
  };
  const nombreSeparado = ['nombres', 'apellidos', 'paterno', 'materno'].map(nombreColumna).filter(Boolean).join(' + ');
  const chips = [
    ['Código SIS', nombreColumna('codigo')],
    // Con el nombre en una sola columna se muestra el orden que se detecto.
    [
      'Nombre',
      nombreColumna('completo')
        ? `${nombreColumna('completo')} · ${config.orden === 'nombres' ? 'nombres y apellidos' : 'apellidos y nombres'}`
        : nombreSeparado,
    ],
    ['Correo', nombreColumna('correo') ?? 'con el código'],
    ['CI', nombreColumna('ci') ?? 'no viene'],
    ['Carrera', nombreColumna('carrera') ?? (carreraNombre || 'de la asignatura')],
  ];

  return (
    <div className="rounded-xl border border-kairos-200 bg-kairos-50/60 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-kairos-gradient text-white">
          <ExcelIcon size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-gray-800">{archivo.name}</p>
          <p className="text-xs text-gray-500">
            {total} estudiante{total === 1 ? '' : 's'}
            {omitidas.length > 0 && ` · ${omitidas.length} fila${omitidas.length === 1 ? '' : 's'} omitida${omitidas.length === 1 ? '' : 's'} (títulos o totales)`}
          </p>
        </div>
        <button type="button" onClick={onCambiar} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50">
          Cambiar archivo
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {chips.map(([etiqueta, valor]) => (
          <span key={etiqueta} className="rounded-full bg-white px-2.5 py-0.5 text-[11px] text-gray-600 shadow-sm">
            <span className="text-gray-400">{etiqueta}:</span> {valor}
          </span>
        ))}
      </div>
    </div>
  );
}

const ESTADOS = {
  nuevo: { texto: 'Nuevo', clase: 'bg-kairos-gradient text-white' },
  // Presentacion final: ya registrado con los mismos datos (por ejemplo, la lista de otro examen).
  existente: { texto: 'Ya registrado', clase: 'bg-kairos-100 text-kairos-800' },
  // Ya inscrito en este examen (lista importada otra vez): no se vuelve a inscribir.
  inscrito: { texto: 'Ya inscrito', clase: 'bg-gray-100 text-gray-700' },
  duplicado: { texto: 'Duplicado', clase: 'bg-amber-100 text-amber-800' },
  error: { texto: 'Con error', clase: 'bg-red-100 text-red-700' },
};

function PanelImportar({ examenId, examen, onNoProgramado, onPlantilla }) {
  const entrada = useRef(null);
  const [archivo, setArchivo] = useState(null);
  // Planilla leida: hojas del libro y como se entendieron sus columnas.
  const [hojas, setHojas] = useState([]);
  const [config, setConfig] = useState(null); // { hoja, filaTitulos, columnas, orden, cantidadApellidos }
  const [carreras, setCarreras] = useState([]);
  const [carreraId, setCarreraId] = useState('');
  const [filasExcel, setFilasExcel] = useState([]);
  const [omitidas, setOmitidas] = useState([]);
  const [revision, setRevision] = useState(null); // { filas, resumen }
  const [mostrar, setMostrar] = useState('todas');
  const [pagina, setPagina] = useState(1);
  const [trabajando, setTrabajando] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  // Importacion repetida (ventana de advertencia): texto del aviso.
  const [repetida, setRepetida] = useState('');
  // Presentacion final: enviar a cada estudiante un correo con sus datos, su QR y el examen
  // (a los nuevos y tambien a los que ya estaban registrados y se inscriben en este examen).
  const [enviarCorreos, setEnviarCorreos] = useState(true);
  // Aviso que queda despues de importar si los inscritos superan la capacidad de los ambientes.
  const [capacidadFinal, setCapacidadFinal] = useState(null);

  // Carreras del sistema; por defecto, la de la asignatura del examen.
  useEffect(() => {
    api.get('/carreras').then((res) => setCarreras(res.data)).catch(() => setCarreras([]));
  }, []);
  useEffect(() => {
    if (!carreraId && examen?.materia?.carrera_id) setCarreraId(String(examen.materia.carrera_id));
  }, [examen, carreraId]);

  function limpiar() {
    setArchivo(null);
    setHojas([]);
    setConfig(null);
    setFilasExcel([]);
    setOmitidas([]);
    setRevision(null);
    setMostrar('todas');
    setPagina(1);
    if (entrada.current) entrada.current.value = '';
  }

  // Al elegir el archivo: se lee, se reconocen las columnas y, si se encontraron el codigo y el
  // nombre, el sistema revisa todas las filas (vista previa).
  async function procesar(f) {
    setMensaje('');
    setError('');
    setRevision(null);
    setCapacidadFinal(null);
    if (!f) return;
    if (/\.xls$/i.test(f.name)) {
      setError('El archivo es de Excel 97-2003 (.xls). Ábrelo en Excel y guárdalo como "Libro de Excel (.xlsx)" (Archivo → Guardar como) y vuelve a subirlo.');
      limpiar();
      return;
    }
    if (!/\.(xlsx|csv)$/i.test(f.name)) {
      setError('Solo se pueden importar archivos de Excel (.xlsx) o CSV (.csv).');
      limpiar();
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setError(`El archivo supera el tamaño máximo de ${MAX_MB} MB.`);
      limpiar();
      return;
    }
    setArchivo(f);
    setConfig(null);
    setFilasExcel([]);
    setOmitidas([]);
    setTrabajando('Leyendo la planilla...');
    try {
      const libro = await leerArchivo(f);
      setHojas(libro);
      const det = detectarEnLibro(libro);
      const sinColumnas = 'No se encontraron en la planilla las columnas del código SIS y del nombre de los estudiantes. '
        + 'Verifica que tenga una fila de títulos, por ejemplo "Código SIS" y "Apellidos y nombres" (o "Nombres" y "Apellidos").';
      if (!det) {
        setError(sinColumnas);
        return;
      }
      // Si la planilla no trae correo, se arma con el codigo SIS (CodigoSIS@est.umss.edu).
      const nueva = { hoja: det.hoja, filaTitulos: det.filaTitulos, columnas: det.columnas, orden: det.orden, cantidadApellidos: 2, generarCorreo: true };
      setConfig(nueva);
      const c0 = nueva.columnas;
      const hay = (k) => c0[k] !== undefined && c0[k] !== '';
      const completa = hay('codigo') && (hay('completo') || (hay('nombres') && (hay('apellidos') || hay('paterno') || hay('materno'))));
      if (completa) await revisar(libro, nueva);
      else {
        setConfig(null);
        setError(sinColumnas);
      }
    } catch (err) {
      setError(err.message || 'No se pudo leer el archivo.');
      limpiar();
    } finally {
      setTrabajando('');
    }
  }

  // Convierte la planilla con la configuracion actual y la manda a revisar.
  async function revisar(libro = hojas, conf = config) {
    if (!conf) return;
    const { filas: convertidas, omitidas: sinCodigo } = convertir(libro[conf.hoja].data, conf);
    setOmitidas(sinCodigo);
    if (!convertidas.length) {
      setError('No se encontraron estudiantes con código SIS en la planilla.');
      setRevision(null);
      return;
    }
    setFilasExcel(convertidas);
    setError('');
    setTrabajando('Revisando la planilla...');
    try {
      const res = await api.post(`/examenes/${examenId}/importar-estudiantes`, {
        filas: convertidas,
        confirmar: false,
        carrera_predeterminada_id: carreraId || undefined,
      });
      setRevision(res.data);
      setMostrar('todas');
      setPagina(1);
    } catch (err) {
      if (err.response?.data?.examen_no_programado) {
        limpiar();
        onNoProgramado(err.response.data);
      } else if (err.response?.data?.filas) {
        // Hay errores: se muestra la vista previa con las filas que fallan.
        // (el aviso de las filas con error se muestra en el paso 3, junto a la lista)
        setRevision(err.response.data);
        setMostrar('error');
        setPagina(1);
      } else {
        setError(primerError(err, 'No se pudo revisar la planilla.'));
      }
    } finally {
      setTrabajando('');
    }
  }

  async function importar() {
    const r = revision?.resumen;
    if (!r || r.errores > 0) return;
    const total = r.nuevos + (r.existentes ?? 0);
    let texto = `¿Importar ${total} estudiante${total === 1 ? '' : 's'} al examen?`;
    if (r.duplicados > 0) texto += ` ${r.duplicados} duplicado${r.duplicados === 1 ? '' : 's'} irá${r.duplicados === 1 ? '' : 'n'} a la central de riesgos.`;
    if (enviarCorreos && total > 0) texto += ` Se enviará su QR y los datos del examen por correo a ${total} estudiante${total === 1 ? '' : 's'}.`;
    if (revision?.capacidad?.excede) {
      const f = revision.capacidad.faltan;
      texto += `\n\nAtención: faltan ${f} lugar${f === 1 ? '' : 'es'} en los ambientes del examen.`;
    }
    if (!confirm(texto)) return;
    setTrabajando('Importando estudiantes...');
    setError('');
    try {
      const res = await api.post(`/examenes/${examenId}/importar-estudiantes`, {
        filas: filasExcel,
        confirmar: true,
        enviar_correos: enviarCorreos,
        carrera_predeterminada_id: carreraId || undefined,
      });
      limpiar();
      setCapacidadFinal(res.data.capacidad?.excede ? res.data.capacidad : null);
      const rr = res.data.resumen ?? {};
      if (res.data.importacion_repetida) {
        // Importacion repetida: solo la advertencia. El mensaje verde aparece unicamente si
        // tambien se importaron estudiantes nuevos, ya registrados o duplicados.
        setRepetida(res.data.aviso_repetida || 'Los estudiantes de la lista ya estaban inscritos en este examen.');
        if (rr.nuevos + rr.existentes + rr.duplicados > 0) setMensaje(res.data.message);
      } else {
        setMensaje(res.data.message);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      if (err.response?.data?.examen_no_programado) {
        limpiar();
        onNoProgramado(err.response.data);
        return;
      }
      if (err.response?.data?.filas) {
        setRevision(err.response.data);
        setMostrar('error');
      }
      setError(primerError(err, 'No se pudo importar la lista de estudiantes.'));
    } finally {
      setTrabajando('');
    }
  }

  const filas = revision?.filas ?? [];
  const visibles = useMemo(() => (mostrar === 'todas' ? filas : filas.filter((f) => f.estado === mostrar)), [filas, mostrar]);
  const ultima = Math.max(1, Math.ceil(visibles.length / POR_PAGINA));
  const pag = visibles.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const r = revision?.resumen;
  const filasConError = filas.filter((f) => f.estado === 'error').length;
  const puedeImportar = r && r.errores === 0 && r.total > 0 && !trabajando;
  const aImportar = r ? r.nuevos + (r.existentes ?? 0) : 0;
  const tarjetas = r
    ? [
        ['todas', 'Total', r.total, 'text-gray-800'],
        ['nuevo', 'Nuevos', r.nuevos, 'text-kairos-700'],
        ['existente', 'Ya registrados', r.existentes ?? 0, 'text-kairos-700'],
        ['inscrito', 'Ya inscritos', r.ya_inscritos ?? 0, 'text-gray-700'],
        ['duplicado', 'Duplicados', r.duplicados, 'text-amber-700'],
        ['error', 'Con error', filasConError, 'text-red-700'],
      ]
    : [];

  return (
    <>
      <Aviso mensaje={mensaje} onCerrar={() => setMensaje('')} />
      <Aviso mensaje={error} tipo="error" onCerrar={() => setError('')} />
      {capacidadFinal && (
        <AvisoCapacidad capacidad={capacidadFinal} examenId={examenId} onCerrar={() => setCapacidadFinal(null)} />
      )}
      {repetida && <VentanaImportacionRepetida aviso={repetida} onCerrar={() => setRepetida('')} />}

      <input
        ref={entrada}
        type="file"
        accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        className="hidden"
        onChange={(e) => {
          procesar(e.target.files?.[0]);
          e.target.value = ''; // permite volver a elegir el mismo archivo
        }}
        disabled={Boolean(trabajando)}
      />

      <Paso
        numero={2}
        titulo="Planilla"
        ayuda="Obligatorio: código SIS, nombres, apellidos y correo"
        accion={
          <button type="button" onClick={onPlantilla} className="inline-flex items-center gap-1.5 text-xs font-medium text-kairos-700 hover:underline">
            <ExcelIcon size={14} />
            Plantilla de ejemplo
          </button>
        }
      >
        {archivo && config && filasExcel.length > 0 && !trabajando ? (
          <ArchivoLeido
            archivo={archivo}
            hojas={hojas}
            config={config}
            carreraNombre={carreras.find((x) => String(x.id) === String(carreraId))?.nombre ?? ''}
            omitidas={omitidas}
            total={filasExcel.length}
            onCambiar={() => entrada.current?.click()}
          />
        ) : (
          <ZonaArchivo trabajando={trabajando} onElegir={() => entrada.current?.click()} onSoltar={procesar} />
        )}
      </Paso>

      {r && (
        <Paso numero={3} titulo="Revisar e importar">
          {/* Resumen: cada tarjeta filtra la lista. */}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {tarjetas.map(([clave, texto, n, color]) => (
              <button
                key={clave}
                type="button"
                onClick={() => {
                  setMostrar(clave);
                  setPagina(1);
                }}
                className={`rounded-xl border px-3 py-2.5 text-left transition hover:bg-gray-50 ${
                  mostrar === clave ? 'border-kairos-500 bg-kairos-50 shadow-sm' : 'border-gray-200 bg-white'
                } ${n === 0 && clave !== 'todas' ? 'opacity-50' : ''}`}
              >
                <span className={`block text-xl font-bold leading-tight ${color}`}>{n}</span>
                <span className="block text-[11px] text-gray-500">{texto}</span>
              </button>
            ))}
          </div>

          {revision?.capacidad?.excede && filasConError === 0 && (
            <AvisoCapacidad capacidad={revision.capacidad} examenId={examenId} className="mt-3" />
          )}

          {filasConError > 0 && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
              <AlertaIcon size={16} />
              {filasConError === 1 ? 'Hay 1 fila con error.' : `Hay ${filasConError} filas con error.`} Corrígela{filasConError === 1 ? '' : 's'} en el Excel y vuelve a subirlo.
            </div>
          )}

          {/* Acciones (fijas arriba al bajar por la lista). */}
          <div className="sticky top-[64px] lg:top-0 z-20 -mx-5 mt-3 border-y border-gray-100 bg-white/95 px-5 py-3 backdrop-blur">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {r.nuevos + (r.existentes ?? 0) > 0 ? (
                <label className="flex cursor-pointer items-center gap-3 text-sm text-gray-700" title="Cada estudiante (nuevo o ya registrado) recibe sus datos, su código QR y los datos del examen en su correo institucional.">
                  <span className="relative inline-flex">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={enviarCorreos}
                      onChange={(e) => setEnviarCorreos(e.target.checked)}
                    />
                    <span className="h-5 w-9 rounded-full bg-gray-300 transition peer-checked:bg-kairos-600" />
                    <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
                  </span>
                  <span>
                    Enviar su QR y el examen por correo
                    {r.nuevos + (r.existentes ?? 0) > 450 && enviarCorreos && (
                      <span className="block text-[11px] text-amber-700">Gmail gratis envía hasta ~500 por día.</span>
                    )}
                  </span>
                </label>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button type="button" onClick={limpiar} className="rounded-lg px-4 py-2 text-sm text-gray-600 hover:bg-gray-100">
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={importar}
                  disabled={!puedeImportar}
                  className="inline-flex items-center gap-2 bg-kairos-gradient text-white text-sm font-medium rounded-lg px-5 py-2 shadow-glow transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
                >
                  <CheckIcon size={16} />
                  {aImportar > 0 ? `Importar ${aImportar} estudiante${aImportar === 1 ? '' : 's'}` : 'Importar'}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-gray-400">
                <tr>
                  <th className="px-3 py-2 font-medium">Fila</th>
                  <th className="px-3 py-2 font-medium">Código SIS</th>
                  <th className="px-3 py-2 font-medium">Apellidos</th>
                  <th className="px-3 py-2 font-medium">Nombres</th>
                  <th className="px-3 py-2 font-medium">CI</th>
                  <th className="px-3 py-2 font-medium">Correo</th>
                  <th className="px-3 py-2 font-medium">Carrera</th>
                  <th className="px-3 py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {pag.map((f) => {
                  const mensajes = f.estado === 'error' ? f.errores : f.estado === 'duplicado' ? f.duplicado : f.avisos ?? [];
                  const colorMensajes = f.estado === 'error' ? 'text-red-700' : f.estado === 'duplicado' ? 'text-amber-800' : 'text-gray-500';
                  return (
                    <tr key={f.fila} className={`border-t border-gray-100 align-top ${f.estado === 'error' ? 'bg-red-50/50' : f.estado === 'duplicado' ? 'bg-amber-50/50' : ''}`}>
                      <td className="px-3 py-2.5 text-xs text-gray-400">{f.fila}</td>
                      <td className="px-3 py-2.5 font-medium text-gray-800">{f.codigo_universitario}</td>
                      {/* Apellidos y nombres en columnas separadas, para revisar que se separaron bien. */}
                      <td className="px-3 py-2.5 text-gray-800">{f.apellidos || <span className="text-gray-400">—</span>}</td>
                      <td className="px-3 py-2.5 text-gray-800">{f.nombres || <span className="text-gray-400">—</span>}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{f.documento_identidad || <span className="text-gray-400">—</span>}</td>
                      <td className="px-3 py-2.5 text-gray-600">{f.correo_institucional || <span className="text-gray-400">—</span>}</td>
                      <td className="px-3 py-2.5 text-gray-600">{f.carrera}</td>
                      <td className="px-3 py-2.5 w-[260px] min-w-[220px]">
                        <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${ESTADOS[f.estado].clase}`}>
                          {ESTADOS[f.estado].texto}
                        </span>
                        {mensajes.length > 0 && (
                          <ul className={`mt-1 space-y-0.5 text-xs ${colorMensajes}`}>
                            {mensajes.map((m) => (
                              <li key={m}>{m}</li>
                            ))}
                          </ul>
                        )}
                        {f.estado === 'duplicado' && <p className="mt-0.5 text-[11px] text-amber-700">Irá a la central de riesgos.</p>}
                      </td>
                    </tr>
                  );
                })}
                {pag.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-sm text-gray-400">No hay filas para mostrar.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Paginacion pagina={pagina} ultima={ultima} total={visibles.length} onCambiar={setPagina} />
        </Paso>
      )}
    </>
  );
}

// Ventana de advertencia: la lista se importo otra vez al mismo examen (traia estudiantes que ya
// estaban inscritos). Presentacion final (observacion de la ingeniera): es un error de quien
// importa, no un riesgo, por eso solo se avisa y NO se registra en la central de riesgos.
// Aviso de capacidad: la lista supera los lugares de los ambientes del examen. Se puede importar
// igual y agregar otra aula en "Editar examen".
function AvisoCapacidad({ capacidad, examenId, onCerrar, className = 'mb-4' }) {
  return (
    <div role="status" className={`flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 ${className}`}>
      <span className="shrink-0 text-amber-600"><AlertaIcon size={20} /></span>
      <div className="flex-1">
        <p className="font-semibold">
          {capacidad.inscritos} estudiantes para {capacidad.lugares} lugares · faltan {capacidad.faltan}
        </p>
        <p className="mt-0.5">{capacidad.mensaje}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Link
          to={`/examenes/editar/${examenId}`}
          className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
        >
          Agregar otra aula
        </Link>
        {onCerrar && (
          <button type="button" onClick={onCerrar} aria-label="Cerrar aviso" className="px-1 text-amber-700 hover:text-amber-900">
            ✕
          </button>
        )}
      </div>
    </div>
  );
}

function VentanaImportacionRepetida({ aviso, onCerrar }) {
  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onCerrar]);

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/40 p-3 overflow-y-auto" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="titulo-repetida" className="w-full max-w-md rounded-2xl bg-white shadow-2xl my-6">
        <div className="flex items-start justify-between gap-3 rounded-t-2xl bg-amber-100 px-5 py-4 text-amber-900">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0"><AlertaIcon size={24} /></span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide opacity-90">Advertencia</p>
              <h2 id="titulo-repetida" className="text-lg font-bold">Importación repetida</h2>
            </div>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="text-xl leading-none opacity-80 hover:opacity-100">✕</button>
        </div>
        <div className="px-5 py-4 text-sm text-gray-700">
          <p>Esta lista ya había sido importada a este examen.</p>
          <p className="mt-2">{aviso}</p>
        </div>
        <div className="flex justify-end border-t border-gray-100 px-5 py-3">
          <button type="button" onClick={onCerrar} autoFocus className="rounded-lg bg-kairos-gradient px-5 py-2 text-sm font-medium text-white shadow-sm hover:opacity-95">
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
