import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../api/client';
import { useAuth } from '../../api/AuthContext';
import { primerError } from '../../api/errores';
import Paginacion from '../../components/Paginacion';
import { IconoTitulo, ClipboardCheckIcon, AlertaIcon, CheckIcon, XIcon, HashIcon, IdCardIcon } from '../../components/Iconos';
import LectorQR from './LectorQR';
import EstadoIngreso from './EstadoIngreso';

const METODOS = [
  { id: 'codigo', etiqueta: 'Código universitario', corta: 'Código' },
  { id: 'documento', etiqueta: 'Documento de identidad', corta: 'CI' },
  { id: 'qr', etiqueta: 'Código QR', corta: 'QR' },
];

const POR_PAGINA = 10;
const ACTUALIZAR_CADA_MS = 5000;

// Colores del resultado de la verificacion.
const TONOS = {
  exito: { fondo: 'bg-green-50', borde: 'border-green-300', texto: 'text-green-800', icono: 'bg-green-500' },
  aviso: { fondo: 'bg-amber-50', borde: 'border-amber-300', texto: 'text-amber-900', icono: 'bg-amber-600' },
  error: { fondo: 'bg-red-50', borde: 'border-red-300', texto: 'text-red-800', icono: 'bg-red-600' },
};

function IconoMetodo({ id, size = 16 }) {
  if (id === 'codigo') return <HashIcon size={size} />;
  if (id === 'documento') return <IdCardIcon size={size} />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3M21 14v.01M17 21h4v-4M14 21v-.01" />
    </svg>
  );
}

// "Andrea Belen Paz Vera" -> "AP"
function iniciales(nombre) {
  const partes = String(nombre ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 2 ? partes[partes.length - 2][0] : partes[1]?.[0] ?? '')).toUpperCase();
}

function Dato({ etiqueta, valor }) {
  return (
    <div className="flex flex-col sm:flex-row sm:gap-6 py-1 text-sm">
      <dt className="sm:w-48 sm:shrink-0 text-gray-500">{etiqueta}</dt>
      <dd className="text-gray-800 break-words min-w-0">{valor}</dd>
    </div>
  );
}

function limpiarValor(metodo, texto) {
  if (metodo === 'codigo') return texto.replace(/[^A-Za-z0-9]/g, '').slice(0, 15);
  if (metodo === 'documento') return texto.replace(/[^A-Za-z0-9 ]/g, '').slice(0, 15);
  return texto.slice(0, 200);
}

// HU-10: Control de ingreso (pantalla "Registrar ingreso"). Sprint 4 (observaciones 19 y
// 20): los ingresos registrados no se editan ni se eliminan. Observacion 8: si el estudiante
// ya esta rindiendo otro examen, no se registra su ingreso, salvo que se registre su salida
// de ese examen con una observacion obligatoria.
export default function ControlIngreso() {
  const { tiene } = useAuth();
  const puedeRegistrar = tiene('control_ingreso.registrar');

  const [examenes, setExamenes] = useState([]);
  const [cargandoExamenes, setCargandoExamenes] = useState(true);
  const [examenId, setExamenId] = useState('');
  const [metodo, setMetodo] = useState('codigo');
  const [valor, setValor] = useState('');
  const [errores, setErrores] = useState({});
  const [errorQr, setErrorQr] = useState('');
  const [escaneando, setEscaneando] = useState(false);
  const [verificando, setVerificando] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [resultado, setResultado] = useState(null);
  // Un solo mensaje a la vez dentro del resultado (no se acumulan avisos).
  const [nota, setNota] = useState(null);
  // Codigo o documento que no pertenece a ningun estudiante (queda en la central de riesgos).
  const [noEncontrado, setNoEncontrado] = useState(null);
  // Mensaje corto al cambiar el estado del ingreso (cerrar, reabrir, llegadas tarde).
  const [avisoVentana, setAvisoVentana] = useState(null);
  const [errorExamenes, setErrorExamenes] = useState('');
  const [resumen, setResumen] = useState(null);
  // Sprint 4 (observacion 9): central de riesgos del examen (intentos de ingreso indebido).
  const [intentos, setIntentos] = useState([]);
  const [tiposRiesgo, setTiposRiesgo] = useState([]);
  const [paginaIntentos, setPaginaIntentos] = useState(1);
  // Presentacion final: ventana de la central de riesgos ({ riesgo, contexto }): muestra la
  // incidencia detectada y permite registrarla en ese momento.
  const [ventana, setVentana] = useState(null);
  const [filtroRiesgo, setFiltroRiesgo] = useState({ buscar: '', motivo: '', nivel: '', incidencia: '' });
  // Sprint 4 (observacion 8): salida del otro examen que el estudiante esta rindiendo.
  const [conSalida, setConSalida] = useState(false);
  const [observacion, setObservacion] = useState('');
  const [errorObservacion, setErrorObservacion] = useState('');
  const examenActual = useRef('');
  const campoRef = useRef(null);
  const formRef = useRef(null);
  const tarjetaRef = useRef(null);
  const lectorRef = useRef(null);
  // Cada verificacion y cada ingreso registrado cuentan: la pantalla se desplaza sola.
  const [verificaciones, setVerificaciones] = useState(0);
  const [ingresosRegistrados, setIngresosRegistrados] = useState(0);
  // Despues de verificar, el campo queda vacio y con el cursor listo para el siguiente.
  const enfocarCampo = () => setTimeout(() => campoRef.current?.focus(), 0);

  // HU-10 (1): examenes programados para la fecha actual. La lista se vuelve a
  // consultar sola (cada 10 s, al volver a la pestaña y al abrir el selector)
  // para que un examen creado despues de abrir esta pantalla aparezca sin recargar.
  const cargarExamenes = useCallback(() => {
    return api
      .get('/control-ingreso/examenes')
      .then((res) => {
        setExamenes(res.data);
        setErrorExamenes('');
      })
      .catch((err) => setErrorExamenes(primerError(err)))
      .finally(() => setCargandoExamenes(false));
  }, []);

  useEffect(() => {
    cargarExamenes();
    const timer = setInterval(cargarExamenes, 10000);
    window.addEventListener('focus', cargarExamenes);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', cargarExamenes);
    };
  }, [cargarExamenes]);

  // HU-12 (6, 7, 8) y HU-26 (8): ultimos ingresos, contador e intentos del examen,
  // actualizados sin recargar la pagina.
  const cargarListas = useCallback(async (id) => {
    if (!id) {
      setResumen(null);
      setIntentos([]);
      return;
    }
    try {
      const [ing, int] = await Promise.all([
        api.get(`/control-ingreso/examenes/${id}/ingresos`),
        api.get(`/control-ingreso/examenes/${id}/riesgos`),
      ]);
      if (examenActual.current === id) {
        setResumen(ing.data);
        setIntentos(int.data.riesgos ?? []);
        setTiposRiesgo(int.data.tipos ?? []);
      }
    } catch {
      // Se reintenta en la siguiente actualizacion.
    }
  }, []);

  useEffect(() => {
    examenActual.current = examenId;
    setPaginaIntentos(1);
    cargarListas(examenId);
    if (!examenId) return undefined;
    const t = setInterval(() => cargarListas(examenId), ACTUALIZAR_CADA_MS);
    return () => clearInterval(t);
  }, [examenId, cargarListas]);

  function limpiarResultados() {
    setVentana(null);
    setConSalida(false);
    setObservacion('');
    setErrorObservacion('');
    setResultado(null);
    setNota(null);
    setNoEncontrado(null);
    setErrores({});
    setErrorQr('');
  }

  function cambiarExamen(id) {
    setExamenId(id);
    setAvisoVentana(null);
    setEscaneando(false);
    limpiarResultados();
  }

  function cambiarMetodo(id) {
    if (id === metodo) return;
    setMetodo(id);
    setValor('');
    setEscaneando(false);
    limpiarResultados();
  }

  // HU-10 (13): limpia los datos mostrados y el campo de busqueda.
  function nuevaVerificacion() {
    setValor('');
    setEscaneando(false);
    limpiarResultados();
    enfocarCampo();
  }

  async function verificar(metodoUsado, valorUsado) {
    const nuevos = {};
    if (!examenId) nuevos.examen = 'Seleccione un examen.';
    if (metodoUsado !== 'qr' && !valorUsado.trim()) {
      nuevos.valor = 'Ingrese el código universitario o documento de identidad.';
    }
    setErrores(nuevos);
    setErrorQr('');
    if (Object.keys(nuevos).length) {
      setResultado(null);
      setNota(null);
      setNoEncontrado(null);
      return;
    }

    setVerificando(true);
    setNota(null);
    setNoEncontrado(null);
    try {
      const res = await api.post('/control-ingreso/verificar', {
        examen_id: Number(examenId),
        metodo: metodoUsado,
        valor: valorUsado.trim(),
      });
      const d = res.data;
      setResultado({ ...d, metodoUsado, registrado: false });
      if (d.ventana) setResumen((r) => (r ? { ...r, ventana: d.ventana } : r));
      setEscaneando(false);
      setValor('');
      setVerificaciones((n) => n + 1);
      setConSalida(false);
      setObservacion('');
      setErrorObservacion('');
      // Presentacion final: todo intento que queda en la central de riesgos (ingreso repetido,
      // expulsado, no inscrito, no habilitado, en otro examen) abre la ventana de la incidencia.
      setVentana(d.riesgo ? { riesgo: d.riesgo, contexto: d } : null);

      if (d.intento_registrado) cargarListas(examenId);
    } catch (err) {
      setResultado(null);
      setVentana(null);
      // Sprint 4 (observacion 9): estudiante no encontrado o QR no valido: el intento queda en la
      // central de riesgos y se puede registrar la incidencia en ese momento.
      const riesgo = err?.response?.data?.riesgo;
      if (riesgo) {
        setNoEncontrado({ mensaje: err.response.data.message, valor: valorUsado.trim(), riesgo });
        setVerificaciones((n) => n + 1);
        setVentana({ riesgo, contexto: { noEncontrado: err.response.data.message } });
        if (metodoUsado === 'qr') setEscaneando(false);
        setValor('');
        setErrores({});
        cargarListas(examenId);
        return;
      }
      const mensaje = primerError(err, 'No se pudo verificar la identidad. Intente nuevamente.');
      if (metodoUsado === 'qr') {
        setErrorQr(mensaje);
      } else {
        setErrores({ valor: mensaje });
      }
    } finally {
      setVerificando(false);
      if (metodoUsado !== 'qr') enfocarCampo();
    }
  }

  function enviar(e) {
    e.preventDefault();
    if (metodo === 'qr') {
      // Con el metodo Codigo QR se activa la camara del dispositivo (no hay campo de texto).
      if (!examenId) {
        setErrores({ examen: 'Seleccione un examen.' });
        return;
      }
      setErrores({});
      setErrorQr('');
      setResultado(null);
      setNota(null);
      setNoEncontrado(null);
      setEscaneando(true);
      return;
    }
    verificar(metodo, valor);
  }

  function qrLeido(texto) {
    verificar('qr', texto);
  }

  function falloCamara() {
    setEscaneando(false);
    setErrorQr('No se pudo acceder a la cámara del dispositivo.');
  }

  // HU-12: registrar el ingreso del estudiante habilitado.
  async function registrarIngreso() {
    if (!resultado || registrando) return;
    const salida = Boolean(resultado.otro_examen) && conSalida;
    if (salida && !observacion.trim()) {
      setErrorObservacion('La observación es obligatoria para registrar la salida del otro examen.');
      return;
    }
    setErrorObservacion('');
    setRegistrando(true);
    try {
      const res = await api.post('/control-ingreso/ingresos', {
        examen_id: Number(examenId),
        estudiante_id: resultado.estudiante.id,
        metodo: resultado.metodoUsado,
        ...(salida ? { registrar_salida: true, observacion: observacion.trim() } : {}),
      });
      setResultado((r) => ({
        ...r,
        registrado: true,
        minutos_tarde: res.data.ingreso.minutos_tarde,
        otro_examen: null,
        ingreso_previo: {
          hora: res.data.ingreso.hora,
          registrado_por: res.data.ingreso.registrado_por,
        },
      }));
      setNota({ tipo: 'exito', texto: res.data.message });
      setIngresosRegistrados((n) => n + 1);
      enfocarCampo();
      setResumen(res.data.resumen);
      cargarListas(examenId);
    } catch (err) {
      const estado = err.response?.status;
      if (err.response?.data?.bloqueo_ingreso) {
        // Ventana de ingreso: se cerro el ingreso o ya no se aceptan tardios.
        setResultado((r) => ({ ...r, bloqueo_ingreso: err.response.data.bloqueo_ingreso, tardio: null }));
        if (err.response.data.ventana) setResumen((r) => (r ? { ...r, ventana: err.response.data.ventana } : r));
        setNota(null);
        cargarListas(examenId);
      } else if (estado === 409 && err.response.data.otro_examen) {
        // Sprint 4: el estudiante esta rindiendo otro examen.
        setResultado((r) => ({ ...r, otro_examen: err.response.data.otro_examen }));
        setNota(null);
      } else if (estado === 409) {
        // HU-13: ya tenia un ingreso registrado (por ejemplo, registrado por otro usuario a la vez).
        const previo = err.response.data.ingreso_previo;
        setResultado((r) => ({ ...r, ingreso_previo: previo }));
        setNota(null);
        cargarListas(examenId);
      } else if (!err.response || estado >= 500) {
        // HU-12 (10): error de conexion.
        setNota({ tipo: 'error', texto: 'No se pudo registrar el ingreso. Intente nuevamente.' });
      } else {
        setNota({ tipo: 'error', texto: primerError(err, 'No se pudo registrar el ingreso. Intente nuevamente.') });
      }
    } finally {
      setRegistrando(false);
    }
  }

  // El mensaje de cerrar / reabrir / llegadas tarde se borra solo a los 5 segundos.
  useEffect(() => {
    if (!avisoVentana) return undefined;
    const t = setTimeout(() => setAvisoVentana(null), 5000);
    return () => clearTimeout(t);
  }, [avisoVentana]);

  // Al verificar (sobre todo con el QR en el celular) la pantalla baja sola hasta el resultado,
  // para tener a la vista el estado y el boton "Registrar ingreso" sin deslizar.
  useEffect(() => {
    if (!verificaciones) return undefined;
    const t = setTimeout(() => {
      const el = tarjetaRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const alto = window.innerHeight;
      const barra = window.innerWidth < 1024 ? 76 : 16; // barra superior fija en el celular
      // Si la tarjeta cabe, se alinea abajo (boton visible); si no, se muestra desde su inicio.
      const cabe = r.height <= alto - barra - 16;
      const destino = cabe ? window.scrollY + r.bottom - alto + 16 : window.scrollY + r.top - barra;
      if (r.top < barra || r.bottom > alto) window.scrollTo({ top: Math.max(0, destino), behavior: 'smooth' });
    }, 80);
    return () => clearTimeout(t);
  }, [verificaciones]);

  // Al presionar "Escanear QR" la pantalla baja sola hasta el cuadro de la camara, para
  // centrar el codigo QR sin deslizar (sobre todo en el celular).
  useEffect(() => {
    if (!escaneando) return undefined;
    const t = setTimeout(() => {
      const el = lectorRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const alto = window.innerHeight;
      const barra = window.innerWidth < 1024 ? 76 : 16;
      const libre = alto - barra;
      // Si el cuadro cabe en la pantalla se centra; si no, se muestra desde arriba.
      const destino = r.height <= libre ? window.scrollY + r.top - barra - (libre - r.height) / 2 : window.scrollY + r.top - barra - 8;
      if (r.top < barra || r.bottom > alto) window.scrollTo({ top: Math.max(0, destino), behavior: 'smooth' });
    }, 150);
    return () => clearTimeout(t);
  }, [escaneando]);

  // Con el ingreso registrado se vuelve arriba, al boton "Escanear QR" / al campo, para el siguiente.
  useEffect(() => {
    if (!ingresosRegistrados) return undefined;
    const t = setTimeout(() => {
      const el = formRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const barra = window.innerWidth < 1024 ? 76 : 16;
      if (r.top < barra || r.bottom > window.innerHeight) {
        window.scrollTo({ top: Math.max(0, window.scrollY + r.top - barra - 8), behavior: 'smooth' });
      }
    }, 900);
    return () => clearTimeout(t);
  }, [ingresosRegistrados]);

  const etiquetaCampo = METODOS.find((m) => m.id === metodo).etiqueta;
  // Presentacion final: filtros de la central de riesgos del examen.
  const textoRiesgo = filtroRiesgo.buscar.trim().toLowerCase();
  const intentosFiltrados = intentos.filter(
    (i) =>
      (!filtroRiesgo.motivo || i.motivo === filtroRiesgo.motivo) &&
      (!filtroRiesgo.nivel || i.nivel === filtroRiesgo.nivel) &&
      (!filtroRiesgo.incidencia || (filtroRiesgo.incidencia === 'con') === Boolean(i.incidencia)) &&
      (!textoRiesgo || [i.codigo, i.nombre].some((v) => String(v ?? '').toLowerCase().includes(textoRiesgo)))
  );
  const motivosRiesgo = [...new Set(intentos.map((i) => i.motivo))].sort();
  const totalAlto = intentos.filter((i) => i.nivel === 'Alto').length;
  const sinIncidencia = intentos.filter((i) => !i.incidencia).length;
  const reincidentes = new Set(intentos.filter((i) => i.antecedentes > 1).map((i) => i.codigo)).size;
  const ultimaIntentos = Math.max(1, Math.ceil(intentosFiltrados.length / POR_PAGINA));
  const intentosVisibles = intentosFiltrados.slice((paginaIntentos - 1) * POR_PAGINA, paginaIntentos * POR_PAGINA);
  const filtrar = (campo, v) => {
    setFiltroRiesgo((f) => ({ ...f, [campo]: v }));
    setPaginaIntentos(1);
  };

  const habilitado = resultado?.estado === 'habilitado';
  const noInscrito = resultado?.estado === 'no_inscrito';
  const yaIngreso = !!resultado?.ingreso_previo;
  const expulsado = Boolean(resultado?.expulsion);
  const conSituacion = Boolean(resultado?.situacion) && !expulsado;
  const enOtroExamen = Boolean(resultado?.otro_examen) && !resultado?.registrado;
  // Presentacion final: con una situacion excepcional registrada no se puede registrar el ingreso.
  const bloqueadoPorSituacion = Boolean(resultado?.situacion?.bloquea_ingreso) || Boolean(resultado?.duplicado);
  const duplicado = Boolean(resultado?.duplicado);
  // Ventana de ingreso: ingreso cerrado o tardio no permitido (bloqueo), o tardio permitido.
  const bloqueo = resultado?.bloqueo_ingreso ?? null;
  const tardio = !resultado?.registrado && !bloqueo ? resultado?.tardio ?? null : null;
  const botonActivo = habilitado && !yaIngreso && !bloqueadoPorSituacion && !bloqueo && !registrando && (!enOtroExamen || conSalida);

  // Un solo estado visible por verificacion: titulo, detalle y color.
  const estado = noEncontrado
    ? { tono: 'error', titulo: 'Persona no registrada', detalle: `${noEncontrado.mensaje} El código o documento ${noEncontrado.valor ? `"${noEncontrado.valor}" ` : ''}no pertenece a ningún estudiante.` }
    : !resultado
      ? null
      : resultado.registrado
        ? {
            tono: 'exito',
            titulo: resultado.minutos_tarde ? `Ingreso tardío registrado · ${resultado.minutos_tarde} min` : 'Ingreso registrado',
            detalle: nota?.texto ?? `Ingreso registrado a las ${resultado.ingreso_previo?.hora ?? ''}.`,
          }
        : noInscrito
          ? { tono: 'error', titulo: 'No inscrito en el examen', detalle: 'No se puede registrar su ingreso mientras no esté inscrito en el examen seleccionado.' }
          : expulsado
            ? { tono: 'error', titulo: 'Expulsado del examen', detalle: 'No puede volver a ingresar a este examen.' }
            : duplicado
              ? { tono: 'error', titulo: 'Duplicado en la importación', detalle: 'No se puede registrar su ingreso a este examen.' }
              : conSituacion
                ? { tono: 'aviso', titulo: 'Situación excepcional', detalle: resultado.situacion.bloquea_ingreso ? 'No se puede registrar su ingreso mientras tenga esta situación.' : 'Revisa la situación registrada antes de dejarlo ingresar.' }
                : bloqueo
                  ? { tono: 'error', titulo: bloqueo.titulo, detalle: bloqueo.mensaje }
                : habilitado && yaIngreso
                  ? {
                      tono: 'aviso',
                      titulo: 'Ingreso ya registrado',
                      detalle: `Ingresó a las ${resultado.ingreso_previo.hora ?? '—'}${resultado.ingreso_previo.registrado_por ? ` · registrado por ${resultado.ingreso_previo.registrado_por}` : ''}${resultado.ingreso_previo.ambiente ? ` · ${resultado.ingreso_previo.ambiente}` : ''}.`,
                    }
                  : habilitado && enOtroExamen
                    ? { tono: 'aviso', titulo: 'Está rindiendo otro examen', detalle: 'No puede ingresar a dos exámenes a la vez.' }
                    : habilitado && tardio
                      ? { tono: 'aviso', titulo: `Ingreso tardío · ${tardio.minutos} min`, detalle: `Habilitado. Llegó después de la hora de inicio (${tardio.inicio}).` }
                    : habilitado
                      ? { tono: 'exito', titulo: 'Habilitado', detalle: 'Identidad verificada. Puede registrar su ingreso.' }
                      : { tono: 'error', titulo: 'No habilitado', detalle: resultado.motivo ? `Motivo: ${resultado.motivo}` : 'El estudiante no está habilitado para este examen.' };
  // Intento que quedo en la central de riesgos (se puede abrir para registrar la incidencia).
  const riesgoActual = noEncontrado?.riesgo ?? resultado?.riesgo ?? null;
  const examenElegido = examenes.find((ex) => String(ex.id) === examenId);

  return (
    <div className="max-w-6xl">
      <div className="flex items-center gap-3 mb-6">
        <IconoTitulo><ClipboardCheckIcon size={22} /></IconoTitulo>
        <div>
          <h1 className="text-2xl font-semibold text-gray-800">Control de ingreso</h1>
          <p className="text-sm text-gray-500">Verifica la identidad de cada estudiante y registra su ingreso.</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-kairos-100/70 shadow-md mb-5">
        {/* Examen */}
        <div className="p-5">
          <label htmlFor="examen" className="block text-sm font-medium text-gray-700 mb-1.5">Examen</label>
          <select
            id="examen"
            className="input"
            value={examenId}
            onFocus={cargarExamenes}
            onChange={(e) => cambiarExamen(e.target.value)}
          >
            <option value="">Seleccione un examen</option>
            {examenes.map((ex) => (
              <option key={ex.id} value={String(ex.id)}>
                {/* El tipo va primero: asi se ve aunque el texto se corte en el celular. */}
                {`${ex.tipo ? `${ex.tipo} · ` : ''}${ex.asignatura} — ${ex.fecha} ${ex.hora} — ${ex.ambiente}`}
              </option>
            ))}
          </select>
          {errores.examen && <p className="text-red-500 text-xs mt-1">{errores.examen}</p>}
          {errorExamenes && <p className="text-red-500 text-xs mt-1">{errorExamenes}</p>}
          {!cargandoExamenes && examenes.length === 0 && (
            <p className="text-xs text-gray-400 mt-2">
              No tienes exámenes asignados para hoy. Solo aparecen los exámenes en los que el docente te agregó en
              &quot;Compartir con personal de control de ingreso&quot;.
            </p>
          )}

          {/* Examen elegido: tipo, hora, aula, estado y la ventana de ingreso */}
          {examenElegido && resumen && (
            <>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                {examenElegido.tipo && (
                  <span className="rounded-full bg-kairos-gradient px-3 py-1 font-semibold text-white">{examenElegido.tipo}</span>
                )}
                <span className="rounded-full bg-gray-100 px-3 py-1 text-gray-700">{examenElegido.hora}</span>
                <span className="rounded-full bg-gray-100 px-3 py-1 text-gray-700">{examenElegido.ambiente}</span>
                {examenElegido.estado && (
                  <span className="rounded-full bg-kairos-50 px-3 py-1 font-medium text-kairos-700 capitalize">{examenElegido.estado}</span>
                )}
              </div>
              <EstadoIngreso
                examenId={examenId}
                ventana={resumen.ventana}
                puedeGestionar={puedeRegistrar}
                onCambio={(v) => setResumen((r) => (r ? { ...r, ventana: v } : r))}
                onAviso={setAvisoVentana}
              />
              {avisoVentana && (
                <p
                  role={avisoVentana.tipo === 'error' ? 'alert' : 'status'}
                  className={`mt-2 text-xs ${avisoVentana.tipo === 'error' ? 'text-red-600' : 'text-gray-500'}`}
                >
                  {avisoVentana.texto}
                </p>
              )}
            </>
          )}
        </div>

        {/* Metodo de verificacion */}
        {puedeRegistrar && (
          <form ref={formRef} onSubmit={enviar} noValidate className="border-t border-gray-100 p-5">
            <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-2 mb-4" role="tablist" aria-label="Método de verificación">
              {METODOS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={metodo === m.id}
                  onClick={() => cambiarMetodo(m.id)}
                  className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-full border px-2 sm:px-4 py-1.5 text-xs sm:text-sm transition-colors ${
                    metodo === m.id
                      ? 'border-kairos-200 bg-kairos-50 text-kairos-700 font-semibold'
                      : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  <span className="hidden sm:inline-flex"><IconoMetodo id={m.id} /></span>
                  <span className="sm:hidden">{m.corta}</span>
                  <span className="hidden sm:inline">{m.etiqueta}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              {metodo !== 'qr' ? (
                <div className="relative flex-1">
                  <label htmlFor="busqueda" className="sr-only">{etiquetaCampo}</label>
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                    <IconoMetodo id={metodo} size={18} />
                  </span>
                  <input
                    id="busqueda"
                    ref={campoRef}
                    className={`input !pl-10 text-base tracking-wide ${errores.valor ? 'input-error' : ''}`}
                    placeholder={metodo === 'codigo' ? 'Código universitario' : 'Documento de identidad'}
                    value={valor}
                    onChange={(e) => setValor(limpiarValor(metodo, e.target.value))}
                    autoComplete="off"
                    autoFocus
                    maxLength={15}
                  />
                </div>
              ) : (
                <p className="flex-1 self-center text-sm text-gray-500">Presiona “Escanear QR” y muestra el código a la cámara.</p>
              )}
              <button
                type="submit"
                disabled={verificando}
                className="bg-kairos-gradient text-white text-sm font-medium rounded-lg px-6 py-2.5 shadow-glow disabled:opacity-60"
              >
                {verificando ? 'Verificando...' : metodo === 'qr' ? 'Escanear QR' : 'Verificar'}
              </button>
              <button
                type="button"
                onClick={nuevaVerificacion}
                className="border border-gray-300 text-gray-700 text-sm font-medium rounded-lg px-5 py-2.5 hover:bg-gray-50"
              >
                Nueva verificación
              </button>
            </div>
            {errores.valor && <p className="text-red-500 text-xs mt-1.5">{errores.valor}</p>}
          </form>
        )}
      </div>

      {puedeRegistrar && metodo === 'qr' && (escaneando || errorQr) && (
        escaneando ? (
          <div ref={lectorRef}>
            <LectorQR onLeido={qrLeido} onFalloCamara={falloCamara} error={errorQr} />
          </div>
        ) : (
          <p className="mb-5 rounded-lg border border-red-200 bg-red-50 text-red-700 font-semibold text-sm px-4 py-3">
            {errorQr}
          </p>
        )
      )}

      {/* Presentacion final: ventana de la central de riesgos con la incidencia detectada. */}
      {ventana && (
        <VentanaRiesgo
          key={ventana.riesgo.id}
          riesgo={ventana.riesgo}
          contexto={ventana.contexto}
          tipos={tiposRiesgo}
          puedeRegistrar={puedeRegistrar}
          onRegistrada={(r) => {
            setVentana((v) => ({ ...v, riesgo: r }));
            // El estado del resultado muestra "Incidencia registrada" (sin otro aviso apilado).
            if (resultado?.riesgo?.id === r.id) setResultado((x) => ({ ...x, riesgo: r }));
            if (noEncontrado?.riesgo?.id === r.id) setNoEncontrado((x) => ({ ...x, riesgo: r }));
            cargarListas(examenId);
          }}
          onCerrar={() => setVentana(null)}
        />
      )}

      {/* HU-11: resultado de la validacion (un solo bloque, se reemplaza en cada verificacion) */}
      {estado && (
        <div ref={tarjetaRef} className={`bg-white rounded-2xl border shadow-md mb-5 overflow-hidden ${TONOS[estado.tono].borde}`}>
          <div className={`flex flex-wrap items-center gap-3 px-4 sm:px-5 py-4 ${TONOS[estado.tono].fondo}`} role="status" aria-live="polite">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white ${TONOS[estado.tono].icono}`}>
              {estado.tono === 'exito' ? <CheckIcon size={22} /> : estado.tono === 'aviso' ? <AlertaIcon size={22} /> : <XIcon size={22} />}
            </span>
            <div className="flex-1 min-w-[12rem]">
              <p className={`text-lg font-bold ${TONOS[estado.tono].texto}`}>{estado.titulo}</p>
              <p className={`text-sm ${TONOS[estado.tono].texto}`}>{estado.detalle}</p>
            </div>
            {riesgoActual && (
              <button
                type="button"
                onClick={() => setVentana({ riesgo: riesgoActual, contexto: noEncontrado ? { noEncontrado: noEncontrado.mensaje } : resultado })}
                className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium ${
                  riesgoActual.incidencia
                    ? 'border-green-300 bg-white text-green-700'
                    : 'border-amber-300 bg-white text-amber-800 hover:bg-amber-50'
                }`}
              >
                {riesgoActual.incidencia ? 'Incidencia registrada' : 'En la central de riesgos · Registrar incidencia'}
              </button>
            )}
          </div>

          {resultado && (
            <div className="px-5 py-4">
              <div className="flex items-center gap-3 mb-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-kairos-50 text-kairos-700 font-semibold">
                  {iniciales(resultado.estudiante.nombre_completo)}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-gray-800 truncate">{resultado.estudiante.nombre_completo}</p>
                  <p className="text-sm text-gray-500">
                    {resultado.estudiante.codigo_universitario} · CI {resultado.estudiante.documento_identidad || 'no registrado'}
                  </p>
                </div>
              </div>
              <dl className="grid gap-x-6 sm:grid-cols-2">
                <Dato etiqueta="Carrera" valor={resultado.estudiante.carrera} />
                <Dato etiqueta="Correo institucional" valor={resultado.estudiante.correo_institucional} />
              </dl>

              {/* Sprint 4 (observacion 8): el estudiante ya esta rindiendo otro examen */}
              {enOtroExamen && (
                <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <p>
                    <span className="font-semibold">Otro examen:</span> {resultado.otro_examen.asignatura} · {resultado.otro_examen.fecha} ·{' '}
                    {resultado.otro_examen.hora}
                    {resultado.otro_examen.ambiente ? ` · ${resultado.otro_examen.ambiente}` : ''} — ingresó a las{' '}
                    {resultado.otro_examen.hora_ingreso}.
                  </p>
                  <label className="mt-3 flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-amber-600"
                      checked={conSalida}
                      onChange={(e) => {
                        setConSalida(e.target.checked);
                        setErrorObservacion('');
                      }}
                    />
                    Registrar su salida del otro examen y permitir el ingreso
                  </label>
                  {conSalida && (
                    <div className="mt-2">
                      <label htmlFor="observacion-salida" className="block text-xs font-medium text-amber-900 mb-1">
                        Observación (obligatoria)
                      </label>
                      <textarea
                        id="observacion-salida"
                        className="input bg-white"
                        rows={2}
                        maxLength={300}
                        placeholder="Ej.: El estudiante entregó el examen de Cálculo y sale para rendir este examen."
                        value={observacion}
                        onChange={(e) => {
                          setObservacion(e.target.value);
                          setErrorObservacion('');
                        }}
                      />
                      <p className="text-xs text-amber-800 mt-1">{observacion.length}/300 · La hora de salida se toma del servidor.</p>
                      {errorObservacion && <p className="text-xs text-red-600 mt-1">{errorObservacion}</p>}
                    </div>
                  )}
                </div>
              )}

              {/* Presentacion final: expulsion del estudiante en este examen */}
              {expulsado && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  Expulsado a las {resultado.expulsion.hora}
                  {resultado.expulsion.registrado_por ? ` por ${resultado.expulsion.registrado_por}` : ''}. Motivo:{' '}
                  {resultado.expulsion.motivo}
                </div>
              )}

              {/* Presentacion final: duplicado en la importacion desde Excel */}
              {duplicado && <CajaDuplicado duplicado={resultado.duplicado} />}

              {/* Presentacion final: situacion excepcional registrada (HU-25) */}
              {conSituacion && <CajaSituacion situacion={resultado.situacion} />}

              {/* Ventana de ingreso: tardio permitido (queda una incidencia) */}
              {tardio && habilitado && !yaIngreso && (
                <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
                  Al registrar su ingreso se guarda una incidencia <b>&quot;Ingreso tardío ({tardio.minutos} min)&quot;</b> en la central de
                  riesgos.
                </div>
              )}
              {bloqueo && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
                  No se registra su ingreso. El intento quedó en la central de riesgos como <b>&quot;{bloqueo.motivo}&quot;</b>.
                </div>
              )}

              {nota?.tipo === 'error' && (
                <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{nota.texto}</p>
              )}

              <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-gray-100 pt-4">
                {/* HU-11 (8): asignatura, fecha, hora y ambiente del examen */}
                <p className="text-xs text-gray-500">
                  {resultado.examen.tipo ? `${resultado.examen.tipo} · ` : ''}
                  {resultado.examen.asignatura} · {resultado.examen.fecha} · {resultado.examen.hora} · {resultado.examen.ambiente}
                </p>
                {/* El boton solo aparece cuando el ingreso se puede registrar. */}
                {!resultado.registrado && habilitado && !yaIngreso && !bloqueadoPorSituacion && !bloqueo && (
                  <button
                    type="button"
                    onClick={registrarIngreso}
                    disabled={!botonActivo}
                    className={`text-sm font-medium rounded-lg px-6 py-2.5 ${
                      !botonActivo
                        ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                        : tardio
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : 'bg-kairos-gradient text-white shadow-glow'
                    }`}
                  >
                    {registrando
                      ? 'Registrando...'
                      : enOtroExamen && conSalida
                        ? 'Registrar salida e ingreso'
                        : tardio
                          ? 'Registrar ingreso tardío'
                          : 'Registrar ingreso'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* HU-12: ultimos ingresos y contador */}
      {examenId && resumen && (
        <div className="bg-white rounded-2xl border border-kairos-100/70 shadow-md p-5 mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-lg font-semibold text-gray-800">Últimos ingresos</h2>
            <span className="rounded-full bg-kairos-50 px-3 py-1 text-sm font-semibold text-kairos-700">
              {resumen.ingresados} ingresados / {resumen.habilitados} habilitados
              {resumen.ventana?.tardios > 0 && ` · ${resumen.ventana.tardios} ${resumen.ventana.tardios === 1 ? 'tardío' : 'tardíos'}`}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="bg-kairos-50/80 text-kairos-800 text-left">
                <tr>
                  <th className="px-3 py-2">Hora</th>
                  <th className="px-3 py-2">Llegada</th>
                  <th className="px-3 py-2">Nombre completo</th>
                  <th className="px-3 py-2">Código universitario</th>
                  <th className="px-3 py-2">Documento de identidad</th>
                  <th className="px-3 py-2">Carrera</th>
                  <th className="px-3 py-2">Correo institucional</th>
                  <th className="px-3 py-2">Ambiente</th>
                  <th className="px-3 py-2">Registrado por</th>
                </tr>
              </thead>
              <tbody>
                {resumen.ultimos.map((i) => (
                  <tr key={i.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2 whitespace-nowrap font-medium text-gray-700">{i.hora}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {i.minutos_tarde > 0 ? (
                        <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                          Tardío · {i.minutos_tarde} min
                        </span>
                      ) : (
                        <span className="rounded-full border border-green-300 bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-700">A tiempo</span>
                      )}
                    </td>
                    <td className="px-3 py-2">{i.nombre}</td>
                    <td className="px-3 py-2">{i.codigo}</td>
                    <td className="px-3 py-2">{i.documento}</td>
                    <td className="px-3 py-2">{i.carrera}</td>
                    <td className="px-3 py-2">{i.correo}</td>
                    <td className="px-3 py-2">{i.ambiente}</td>
                    <td className="px-3 py-2">{i.registrado_por}</td>
                  </tr>
                ))}
                {resumen.ultimos.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-3 py-4 text-center text-gray-400">
                      Aún no hay ingresos registrados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* HU-26 + Sprint 4 (observacion 9): CENTRAL DE RIESGOS del examen */}
      {examenId && (
        <div className="bg-white rounded-2xl border border-kairos-100/70 shadow-md p-5 mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <h2 className="text-lg font-semibold text-gray-800">Central de riesgos del examen</h2>
          </div>
          <p className="text-xs text-gray-500 mb-3">
            Intentos de ingreso que no corresponden, expulsiones y situaciones excepcionales del examen. No se pueden modificar ni
            eliminar.
          </p>

          {/* Presentacion final: resumen y filtros de la central de riesgos */}
          <div className="flex flex-wrap gap-2 mb-3 text-xs">
            <span className="rounded-full bg-gray-100 px-3 py-1 font-medium text-gray-700">{intentos.length} intentos</span>
            <span className="rounded-full bg-red-600 px-3 py-1 font-semibold text-white">{totalAlto} riesgo alto</span>
            <span className="rounded-full bg-amber-100 px-3 py-1 font-medium text-amber-800">{sinIncidencia} sin incidencia</span>
            <span className="rounded-full bg-red-50 border border-red-200 px-3 py-1 font-medium text-red-700">
              {reincidentes} {reincidentes === 1 ? 'reincidente' : 'reincidentes'}
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 mb-3">
            <input
              className="input"
              placeholder="Buscar por código o nombre"
              value={filtroRiesgo.buscar}
              onChange={(e) => filtrar('buscar', e.target.value)}
              aria-label="Buscar en la central de riesgos"
            />
            <select className="input" aria-label="Motivo" value={filtroRiesgo.motivo} onChange={(e) => filtrar('motivo', e.target.value)}>
              <option value="">Todos los motivos</option>
              {motivosRiesgo.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <select className="input" aria-label="Nivel de riesgo" value={filtroRiesgo.nivel} onChange={(e) => filtrar('nivel', e.target.value)}>
              <option value="">Todos los niveles</option>
              <option value="Alto">Riesgo alto</option>
              <option value="Medio">Riesgo medio</option>
            </select>
            <select className="input" aria-label="Incidencia" value={filtroRiesgo.incidencia} onChange={(e) => filtrar('incidencia', e.target.value)}>
              <option value="">Con y sin incidencia</option>
              <option value="sin">Sin incidencia registrada</option>
              <option value="con">Con incidencia registrada</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-kairos-50/80 text-kairos-800 text-left">
                <tr>
                  <th className="px-3 py-2">Hora</th>
                  <th className="px-3 py-2">Código / documento</th>
                  <th className="px-3 py-2">Estudiante</th>
                  <th className="px-3 py-2">Motivo</th>
                  <th className="px-3 py-2">Riesgo</th>
                  <th className="px-3 py-2">Antecedentes</th>
                  <th className="px-3 py-2">Verificado por</th>
                  <th className="px-3 py-2">Incidencia</th>
                </tr>
              </thead>
              <tbody>
                {intentosVisibles.map((i) => (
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
                    <td className="px-3 py-2 text-xs">
                      {i.antecedentes > 1 ? (
                        <span className="font-semibold text-red-700">{i.antecedentes} intentos (reincidente)</span>
                      ) : (
                        <span className="text-gray-500">Primer intento</span>
                      )}
                    </td>
                    <td className="px-3 py-2">{i.registrado_por}</td>
                    <td className="px-3 py-2">
                      {i.incidencia ? (
                        <button
                          type="button"
                          onClick={() => setVentana({ riesgo: i, contexto: null })}
                          className="text-left text-xs text-green-700 w-56 whitespace-normal hover:underline"
                        >
                          <span className="font-semibold">Registrada: {i.incidencia.tipo} ({i.incidencia.hora})</span>
                          <span className="block text-kairos-700">Ver detalle</span>
                        </button>
                      ) : puedeRegistrar ? (
                        <button
                          type="button"
                          onClick={() => setVentana({ riesgo: i, contexto: null })}
                          className="rounded-lg border border-amber-500 px-3 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50 whitespace-nowrap"
                        >
                          Registrar incidencia
                        </button>
                      ) : (
                        <span className="text-xs text-gray-400">Sin incidencia</span>
                      )}
                    </td>
                  </tr>
                ))}
                {intentosFiltrados.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-3 py-4 text-center text-gray-400">
                      {intentos.length ? 'No hay intentos que coincidan con los filtros.' : 'No hay intentos registrados en este examen.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={paginaIntentos}
            ultima={ultimaIntentos}
            total={intentosFiltrados.length}
            onCambiar={setPaginaIntentos}
          />
        </div>
      )}
    </div>
  );
}

// Presentacion final (observacion de la licenciada): VENTANA de la central de riesgos. Se abre
// sola cuando un intento queda registrado (ingreso repetido, estudiante expulsado, no inscrito,
// no habilitado, en otro examen, persona no registrada o QR no valido) y tambien desde la tabla.
// Muestra la incidencia detectada con sus datos y permite registrarla en ese mismo momento.
const TITULOS_RIESGO = {
  'Ingreso ya registrado': 'El estudiante ya registró su ingreso',
  'Estudiante expulsado': 'Estudiante expulsado de este examen',
  'No inscrito en el examen': 'Estudiante no inscrito en el examen',
  'No habilitado': 'Estudiante no habilitado',
  'No registrado en el sistema': 'Persona no registrada en el sistema',
  'Código QR no válido': 'Código QR no válido',
  'Ya está rindiendo otro examen': 'El estudiante ya está rindiendo otro examen',
  'Registro duplicado en la importación': 'Estudiante duplicado en la importación',
  'Situación excepcional registrada': 'El estudiante tiene una situación excepcional registrada',
  'Situación excepcional': 'Situación excepcional registrada en el examen',
  'Expulsión del examen': 'Estudiante expulsado del examen',
};

// Datos del registro de la importacion desde Excel en el que el estudiante quedo como duplicado.
function CajaDuplicado({ duplicado }) {
  return (
    <div className="mt-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
      <p className="font-semibold">
        Quedó como DUPLICADO al importar la lista de este examen ({duplicado.fecha} {duplicado.hora}
        {duplicado.registrado_por ? `, por ${duplicado.registrado_por}` : ''}).
      </p>
      {duplicado.detalle && <p className="mt-0.5">{duplicado.detalle}</p>}
      <p className="mt-1 font-semibold">No se puede registrar su ingreso a este examen.</p>
    </div>
  );
}

// Datos de la situacion excepcional (HU-25) registrada para el estudiante en el examen.
function CajaSituacion({ situacion }) {
  return (
    <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p className="font-semibold">
        Situación excepcional: {situacion.tipo} — registrada a las {situacion.hora}
        {situacion.registrado_por ? ` por ${situacion.registrado_por}` : ''}.
      </p>
      {situacion.descripcion && <p className="mt-0.5">Descripción: {situacion.descripcion}</p>}
      {situacion.ambiente_destino && <p className="mt-0.5">Ambiente de destino: {situacion.ambiente_destino}</p>}
      {situacion.bloquea_ingreso && (
        <p className="mt-1 font-semibold text-red-700">No se puede registrar su ingreso mientras tenga esta situación excepcional.</p>
      )}
    </div>
  );
}

function FilaVentana({ etiqueta, children }) {
  return (
    <div className="flex flex-col sm:flex-row sm:gap-4 py-1 text-sm">
      <dt className="sm:w-40 sm:shrink-0 text-gray-500">{etiqueta}</dt>
      <dd className="text-gray-800 break-words min-w-0">{children}</dd>
    </div>
  );
}

function VentanaRiesgo({ riesgo, contexto, tipos, puedeRegistrar, onRegistrada, onCerrar }) {
  const sugerido = tipos.find((t) => t.codigo === riesgo.tipo_sugerido) ?? tipos[0];
  // Con una situacion excepcional registrada, el tipo es el de esa situacion y no se cambia.
  const tipoFijo = riesgo.tipo_fijo ?? null;
  const [tipoId, setTipoId] = useState(tipoFijo ? String(tipoFijo.id) : sugerido ? String(sugerido.id) : '');
  const [descripcion, setDescripcion] = useState('');
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);
  const alto = riesgo.nivel === 'Alto';
  const c = contexto ?? {};

  // Se cierra con la tecla Escape.
  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onCerrar]);

  async function registrar(e) {
    e.preventDefault();
    const nuevos = {};
    if (!tipoId) nuevos.tipo = 'El campo Tipo de incidencia es obligatorio.';
    // Con una situacion excepcional, la descripcion es la de esa situacion (no se escribe otra).
    if (!tipoFijo && !descripcion.trim()) nuevos.descripcion = 'El campo Descripción es obligatorio.';
    setErrores(nuevos);
    if (Object.keys(nuevos).length) return;
    setGuardando(true);
    try {
      const res = await api.post(`/control-ingreso/riesgos/${riesgo.id}/incidencia`, {
        tipo_incidencia_id: Number(tipoId),
        ...(tipoFijo ? {} : { descripcion: descripcion.trim() }),
      });
      onRegistrada(res.data.riesgo, res.data.message);
    } catch (err) {
      setErrores({ general: primerError(err, 'No se pudo registrar la incidencia. Intente nuevamente.') });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/40 p-3 overflow-y-auto" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-riesgo" className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl my-6">
        <div className={`flex items-start justify-between gap-3 rounded-t-2xl px-5 py-4 ${alto ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-900'}`}>
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0"><AlertaIcon size={24} /></span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide opacity-90">Central de riesgos · Riesgo {riesgo.nivel}</p>
              <h2 id="titulo-riesgo" className="text-lg font-bold">{TITULOS_RIESGO[riesgo.motivo] ?? riesgo.motivo}</h2>
            </div>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="text-xl leading-none opacity-80 hover:opacity-100">✕</button>
        </div>

        <div className="px-5 py-4">
          <h3 className="text-sm font-semibold text-gray-800 mb-1">Incidencia detectada</h3>
          <dl className="mb-3">
            <FilaVentana etiqueta="Estudiante">{riesgo.nombre ?? <span className="font-medium text-red-700">Persona no registrada</span>}</FilaVentana>
            <FilaVentana etiqueta="Código / documento">{riesgo.codigo}</FilaVentana>
            <FilaVentana etiqueta="Motivo">{riesgo.motivo}</FilaVentana>
            <FilaVentana etiqueta="Fecha y hora">{riesgo.fecha} · {riesgo.hora}</FilaVentana>
            <FilaVentana etiqueta="Antecedentes">
              {riesgo.antecedentes > 1 ? (
                <span className="font-semibold text-red-700">{riesgo.antecedentes} intentos (reincidente)</span>
              ) : (
                'Primer intento'
              )}
            </FilaVentana>
            <FilaVentana etiqueta="Verificado por">{riesgo.registrado_por}</FilaVentana>
          </dl>

          {/* Detalle segun el caso */}
          {c.expulsion && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <p className="font-semibold">Fue expulsado a las {c.expulsion.hora}{c.expulsion.registrado_por ? ` por ${c.expulsion.registrado_por}` : ''}.</p>
              <p className="mt-0.5">Motivo de la expulsión: {c.expulsion.motivo}</p>
            </div>
          )}
          {c.duplicado && (
            <div className="mb-3">
              <CajaDuplicado duplicado={c.duplicado} />
            </div>
          )}
          {!c.expulsion && c.situacion && (
            <div className="mb-3">
              <CajaSituacion situacion={c.situacion} />
            </div>
          )}
          {!c.expulsion && c.ingreso_previo && (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <p className="font-semibold">Ya registró su ingreso a este examen a las {c.ingreso_previo.hora}.</p>
              <p className="mt-0.5">
                Registrado por {c.ingreso_previo.registrado_por}
                {c.ingreso_previo.ambiente ? ` · Ambiente: ${c.ingreso_previo.ambiente}` : ''}. No se puede registrar un segundo ingreso.
              </p>
            </div>
          )}
          {c.otro_examen && (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{c.otro_examen.mensaje}</div>
          )}
          {c.estado === 'no_habilitado' && c.motivo && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <span className="font-semibold">Motivo de inhabilitación:</span> {c.motivo}
            </div>
          )}
          {c.mensaje_estado && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{c.mensaje_estado}</div>
          )}
          {c.noEncontrado && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {c.noEncontrado} El código o documento ingresado no pertenece a ningún estudiante registrado.
            </div>
          )}

          {riesgo.incidencia ? (
            <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-800">
              <p className="font-semibold">Incidencia registrada: {riesgo.incidencia.tipo} ({riesgo.incidencia.hora})</p>
              {riesgo.incidencia.descripcion && <p className="mt-1 text-green-900">{riesgo.incidencia.descripcion}</p>}
            </div>
          ) : puedeRegistrar ? (
            <form onSubmit={registrar} noValidate className="rounded-xl border border-gray-200 bg-gray-50 p-4">
              <h3 className="text-sm font-semibold text-gray-800 mb-2">Registrar incidencia</h3>
              <div className="grid gap-3">
                <div>
                  <label htmlFor="tipo-riesgo" className="block text-xs font-medium text-gray-700 mb-1">Tipo de incidencia</label>
                  {tipoFijo ? (
                    <>
                      <input id="tipo-riesgo" className="input bg-gray-100 text-gray-700 cursor-not-allowed" value={tipoFijo.nombre} readOnly disabled />
                      <p className="text-xs text-gray-500 mt-1">Es el tipo de la situación excepcional registrada para el estudiante; no se puede cambiar.</p>
                    </>
                  ) : (
                    <select id="tipo-riesgo" className="input bg-white" value={tipoId} onChange={(e) => setTipoId(e.target.value)}>
                      <option value="">Seleccione un tipo</option>
                      {tipos.map((t) => (
                        <option key={t.id} value={t.id}>{t.nombre}</option>
                      ))}
                    </select>
                  )}
                  {errores.tipo && <p className="text-xs text-red-600 mt-1">{errores.tipo}</p>}
                </div>
                {tipoFijo ? (
                  <p className="text-xs text-gray-600">
                    Se registra con la descripción de la situación excepcional:{' '}
                    <span className="font-medium text-gray-800">{c.situacion?.descripcion ?? 'la registrada para el estudiante'}</span>
                  </p>
                ) : (
                <div>
                  <label htmlFor="descripcion-riesgo" className="block text-xs font-medium text-gray-700 mb-1">Descripción</label>
                  <textarea
                    id="descripcion-riesgo"
                    className="input bg-white"
                    rows={3}
                    maxLength={500}
                    placeholder="Describe lo que ocurrió y qué se hizo (ej.: volvió a presentarse en la puerta; se le negó o permitió el ingreso)."
                    value={descripcion}
                    onChange={(e) => setDescripcion(e.target.value)}
                  />
                  <p className="text-xs text-gray-400 mt-0.5">{descripcion.length}/500</p>
                  {errores.descripcion && <p className="text-xs text-red-600 mt-1">{errores.descripcion}</p>}
                </div>
                )}
              </div>
              {errores.general && <p className="text-sm text-red-600 mt-2">{errores.general}</p>}
              <div className="flex flex-wrap justify-end gap-2 mt-3">
                <button type="button" onClick={onCerrar} className="border border-gray-300 rounded-lg px-4 py-2 text-sm text-gray-700 hover:bg-white">
                  Ahora no
                </button>
                <button
                  type="submit"
                  disabled={guardando}
                  className={`text-white text-sm font-medium rounded-lg px-5 py-2 disabled:opacity-60 ${alto ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'}`}
                >
                  {guardando ? 'Registrando...' : 'Registrar incidencia'}
                </button>
              </div>
            </form>
          ) : null}

          {(riesgo.incidencia || !puedeRegistrar) && (
            <div className="flex justify-end mt-3">
              <button type="button" onClick={onCerrar} className="bg-kairos-gradient text-white text-sm font-medium rounded-lg px-5 py-2 shadow-glow">
                Cerrar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
