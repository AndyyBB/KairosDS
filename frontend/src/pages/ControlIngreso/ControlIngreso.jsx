import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../../api/client';
import { useAuth } from '../../api/AuthContext';
import { primerError } from '../../api/errores';
import Paginacion from '../../components/Paginacion';
import { IconoTitulo, ClipboardCheckIcon, AlertaIcon, CheckIcon, XIcon, HashIcon, IdCardIcon, UserIcon } from '../../components/Iconos';
import LectorQR from './LectorQR';
import EstadoIngreso from './EstadoIngreso';
import { CajaDuplicado, CajaSituacion, VentanaRiesgo } from './VentanaRiesgo';

// Prueba con la licenciada: codigo universitario, documento de identidad y nombre en un solo
// buscador ("Datos del estudiante"); el codigo QR sigue aparte.
const METODOS = [
  { id: 'datos', etiqueta: 'Datos del estudiante', corta: 'Datos del estudiante' },
  { id: 'qr', etiqueta: 'Código QR', corta: 'Código QR' },
];
const MSG_VACIO = 'Escribe el código universitario, el CI o el nombre del estudiante.';

// Texto con letras y sin numeros: se busca por nombre.
const esNombre = (t) => /\p{L}/u.test(t) && !/\d/.test(t);

const POR_PAGINA = 10;
// Prueba con la licenciada: con 10 filas la pantalla quedaba muy cargada.
const ULTIMOS_VISIBLES = 5;
const ACTUALIZAR_CADA_MS = 5000;

// Colores del resultado de la verificacion.
const TONOS = {
  exito: { fondo: 'bg-green-50', borde: 'border-green-300', texto: 'text-green-800', icono: 'bg-green-500' },
  aviso: { fondo: 'bg-amber-50', borde: 'border-amber-300', texto: 'text-amber-900', icono: 'bg-amber-600' },
  error: { fondo: 'bg-red-50', borde: 'border-red-300', texto: 'text-red-800', icono: 'bg-red-600' },
  // Verificado y habilitado, pero todavia sin registrar: en AZUL para diferenciarlo del ingreso ya
  // registrado (verde).
  pendiente: { fondo: 'bg-blue-50', borde: 'border-blue-300', texto: 'text-blue-800', icono: 'bg-blue-600' },
};

function IconoMetodo({ id, size = 16 }) {
  if (id === 'datos') return <UserIcon size={size} />;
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

// Desplaza la pagina a la posicion "y". Los navegadores de celulares antiguos no entienden
// window.scrollTo({ top, behavior }) (no se movian); ahi se usa la forma clasica scrollTo(0, y).
// Con suave = false se salta directo (se usa como respaldo si el movimiento suave no funciono).
function desplazar(y, suave = true) {
  const destino = Math.max(0, Math.round(y));
  try {
    if (suave && 'scrollBehavior' in document.documentElement.style) {
      const inicio = window.scrollY;
      window.scrollTo({ top: destino, behavior: 'smooth' });
      // Si el navegador no se movio (no soporta el movimiento suave), se salta directo.
      if (Math.abs(destino - inicio) > 4) {
        setTimeout(() => {
          if (window.scrollY === inicio) window.scrollTo(0, destino);
        }, 350);
      }
      return;
    }
  } catch {
    // se usa la forma clasica
  }
  window.scrollTo(0, destino);
}

// Alto visible real de la pantalla (sin el teclado del celular, si esta abierto).
const altoVisible = () => (window.visualViewport ? window.visualViewport.height : window.innerHeight);

// Celular o tablet (pantalla tactil): ahi el teclado tapa la pantalla.
const esTactil = () => {
  try {
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 1024;
  } catch {
    return window.innerWidth < 1024;
  }
};

function limpiarValor(metodo, texto) {
  if (metodo === 'codigo') return texto.replace(/[^A-Za-z0-9]/g, '').slice(0, 15);
  if (metodo === 'documento') return texto.replace(/[^A-Za-z0-9 ]/g, '').slice(0, 15);
  // Datos del estudiante: codigo, documento (con complemento) o nombre con tildes.
  if (metodo === 'datos') return texto.replace(/[^\p{L}0-9 .]/gu, '').replace(/\s{2,}/g, ' ').slice(0, 60);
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
  // Desde Monitoreo se llega con ?examen=ID: el examen queda elegido.
  const [params] = useSearchParams();
  const examenPedido = useRef(params.get('examen'));
  const [metodo, setMetodo] = useState('datos');
  // Varios estudiantes con el nombre buscado: se elige uno de la lista.
  const [candidatos, setCandidatos] = useState(null);
  const [buscandoNombre, setBuscandoNombre] = useState(false);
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
  // Prueba con la licenciada: solo se busca por codigo o nombre y por nivel de riesgo. Las
  // incidencias se registran en Incidencias > Registrar incidencia.
  const [filtroRiesgo, setFiltroRiesgo] = useState({ buscar: '', nivel: '' });
  // La central de riesgos del examen empieza oculta (boton "Ver central de riesgos del examen").
  const [verRiesgos, setVerRiesgos] = useState(false);
  // Sprint 4 (observacion 8): salida del otro examen que el estudiante esta rindiendo.
  const [conSalida, setConSalida] = useState(false);
  const [observacion, setObservacion] = useState('');
  const [errorObservacion, setErrorObservacion] = useState('');
  const examenActual = useRef('');
  const campoRef = useRef(null);
  const formRef = useRef(null);
  const botonRegistrarRef = useRef(null);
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
        // Los examenes que terminaron salen de la lista; si es el que esta elegido, se mantiene
        // en pantalla (muestra "Examen terminado") hasta que se elija otro.
        setExamenes((antes) => {
          const actual = examenActual.current;
          if (actual && !res.data.some((ex) => String(ex.id) === actual)) {
            const elegido = antes.find((ex) => String(ex.id) === actual);
            if (elegido) return [...res.data, elegido];
          }
          return res.data;
        });
        if (examenPedido.current) {
          const pedido = examenPedido.current;
          examenPedido.current = null;
          if (res.data.some((ex) => String(ex.id) === pedido)) {
            examenActual.current = pedido;
            setExamenId(pedido);
          }
        }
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
    setCandidatos(null);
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
      nuevos.valor = MSG_VACIO;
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
    let enfocar = metodoUsado !== 'qr';
    try {
      const res = await api.post('/control-ingreso/verificar', {
        examen_id: Number(examenId),
        metodo: metodoUsado,
        valor: valorUsado.trim(),
      });
      const d = res.data;
      // Con "Datos del estudiante" el servidor dice si lo encontro por codigo o por documento.
      setResultado({ ...d, metodoUsado: d.metodo_usado ?? metodoUsado, registrado: false });
      // Prueba con la licenciada: con un estudiante habilitado no se vuelve al campo. En el
      // celular se cierra el teclado y la pantalla baja al boton "Registrar ingreso"; en la
      // computadora el boton queda enfocado (Enter registra).
      if (d.estado === 'habilitado' && !d.ingreso_previo) {
        enfocar = false;
        campoRef.current?.blur();
      } else if (esTactil()) {
        enfocar = false;
        campoRef.current?.blur();
      }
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
        if (esTactil()) {
          enfocar = false;
          campoRef.current?.blur();
        }
        setVentana({ riesgo, contexto: { noEncontrado: err.response.data.message } });
        if (metodoUsado === 'qr') setEscaneando(false);
        setValor('');
        setErrores({});
        cargarListas(examenId);
        return;
      }
      // El examen ya termino: se actualiza el cuadro (se oculta la verificacion).
      if (err?.response?.data?.terminado && err.response.data.ventana) {
        setResumen((r) => (r ? { ...r, ventana: err.response.data.ventana } : r));
      }
      const mensaje = primerError(err, 'No se pudo verificar la identidad. Intente nuevamente.');
      if (metodoUsado === 'qr') {
        setErrorQr(mensaje);
      } else {
        setErrores({ valor: mensaje });
      }
    } finally {
      setVerificando(false);
      if (enfocar) enfocarCampo();
    }
  }

  function enviar(e) {
    e.preventDefault();
    if (porRegistrar) {
      botonRegistrarRef.current?.focus();
      return;
    }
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
    const texto = valor.trim();
    if (metodo === 'datos' && texto && esNombre(texto)) {
      buscarPorNombre(texto);
      return;
    }
    if (metodo === 'datos' && texto.length > 15) {
      setErrores({ valor: 'El código universitario o CI admite como máximo 15 caracteres.' });
      return;
    }
    setCandidatos(null);
    verificar(metodo, valor);
  }

  // Datos del estudiante con un nombre: si hay uno solo se verifica directo; si hay varios,
  // se muestra la lista para elegir.
  async function buscarPorNombre(texto) {
    if (!examenId) {
      setErrores({ examen: 'Seleccione un examen.' });
      return;
    }
    setErrores({});
    setCandidatos(null);
    setResultado(null);
    setNota(null);
    setNoEncontrado(null);
    setBuscandoNombre(true);
    try {
      const { data } = await api.get(`/control-ingreso/examenes/${examenId}/buscar-estudiante`, { params: { q: texto } });
      const lista = data.estudiantes ?? [];
      if (!lista.length) {
        setErrores({ valor: `No se encontró ningún estudiante con el nombre "${texto}".` });
      } else if (lista.length === 1) {
        await verificar('codigo', lista[0].codigo);
      } else {
        setCandidatos({ texto, lista });
        if (esTactil()) campoRef.current?.blur();
      }
    } catch (err) {
      setErrores({ valor: primerError(err, 'No se pudo buscar al estudiante.') });
    } finally {
      setBuscandoNombre(false);
    }
  }

  function elegirCandidato(est) {
    setCandidatos(null);
    verificar('codigo', est.codigo);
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
      if (err.response?.data?.terminado && err.response.data.ventana) {
        setResumen((r) => (r ? { ...r, ventana: err.response.data.ventana } : r));
      }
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

  // Terminado el examen (hora programada + duracion) se quita el resultado que estaba en pantalla.
  const examenTerminado = Boolean(resumen?.ventana?.terminado);
  useEffect(() => {
    if (!examenTerminado) return;
    setEscaneando(false);
    setValor('');
    setResultado(null);
    setNota(null);
    setNoEncontrado(null);
  }, [examenTerminado]);

  // El mensaje de cerrar / reabrir / llegadas tarde se borra solo a los 5 segundos.
  useEffect(() => {
    if (!avisoVentana) return undefined;
    const t = setTimeout(() => setAvisoVentana(null), 5000);
    return () => clearTimeout(t);
  }, [avisoVentana]);

  // Al verificar, la pantalla baja sola hasta el boton "Registrar ingreso" (o hasta el resultado
  // si no hay ingreso por registrar). Prueba con la licenciada: en celulares antiguos o con
  // pantalla pequena el boton quedaba abajo y el personal seguia verificando sin registrar.
  // Se repite despues de que se cierra el teclado, porque al cerrarse cambia el alto visible.
  useEffect(() => {
    if (!verificaciones) return undefined;
    const mostrar = (suave) => {
      const tarjeta = tarjetaRef.current;
      if (!tarjeta) return;
      const boton = botonRegistrarRef.current;
      const alto = altoVisible();
      const barra = window.innerWidth < 1024 ? 76 : 16; // barra superior fija en el celular
      const rt = tarjeta.getBoundingClientRect();
      if (boton) {
        // En la computadora el boton queda enfocado: con Enter se registra el ingreso.
        if (!esTactil() && document.activeElement !== boton) boton.focus({ preventScroll: true });
        const rb = boton.getBoundingClientRect();
        if (rb.top >= barra && rb.bottom <= alto - 8) return; // ya se ve
        // Si toda la tarjeta cabe, se muestra completa; si no, el boton queda abajo a la vista.
        const cabe = rt.height <= alto - barra - 16;
        desplazar(cabe ? window.scrollY + rt.bottom - alto + 16 : window.scrollY + rb.bottom - alto + 24, suave);
        return;
      }
      if (rt.top >= barra && rt.bottom <= alto) return;
      const cabe = rt.height <= alto - barra - 16;
      desplazar(cabe ? window.scrollY + rt.bottom - alto + 16 : window.scrollY + rt.top - barra, suave);
    };
    // Primero un movimiento suave; si despues el boton sigue sin verse (navegador antiguo o el
    // teclado se cerro y cambio la pantalla), se salta directo hasta el.
    const t1 = setTimeout(() => mostrar(true), 80);
    const t2 = setTimeout(() => mostrar(false), 650);
    const t3 = setTimeout(() => mostrar(false), 1200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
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
      if (r.top < barra || r.bottom > alto) desplazar(destino);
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
        desplazar(window.scrollY + r.top - barra - 8);
      }
    }, 900);
    return () => clearTimeout(t);
  }, [ingresosRegistrados]);

  const etiquetaCampo = METODOS.find((m) => m.id === metodo).etiqueta;
  // Presentacion final: filtros de la central de riesgos del examen.
  const textoRiesgo = filtroRiesgo.buscar.trim().toLowerCase();
  const intentosFiltrados = intentos.filter(
    (i) =>
      (!filtroRiesgo.nivel || i.nivel === filtroRiesgo.nivel) &&
      (!textoRiesgo || [i.codigo, i.nombre].some((v) => String(v ?? '').toLowerCase().includes(textoRiesgo)))
  );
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
  // Ingreso cerrado (bloqueo) o tardio (llego despues de "Iniciar examen"). Prueba con la
  // licenciada: el tardio no cambia el resultado (sin cuadro amarillo), solo lleva una etiqueta.
  const bloqueo = resultado?.bloqueo_ingreso ?? null;
  const tardio = !resultado?.registrado && !bloqueo ? resultado?.tardio ?? null : null;
  const minutosTarde = resultado?.registrado ? resultado?.minutos_tarde ?? 0 : habilitado && !yaIngreso ? tardio?.minutos ?? 0 : 0;
  // Prueba con la licenciada: hay un estudiante verificado con el ingreso todavia sin registrar.
  // Mientras tanto se oculta "Verificar" (vuelve con "Registrar ingreso" o "Nueva verificación").
  const porRegistrar = Boolean(resultado) && !resultado.registrado && habilitado && !yaIngreso && !bloqueadoPorSituacion && !bloqueo;
  const botonActivo = habilitado && !yaIngreso && !bloqueadoPorSituacion && !bloqueo && !registrando && (!enOtroExamen || conSalida);

  // Un solo estado visible por verificacion: titulo, detalle y color.
  const estado = noEncontrado
    ? { tono: 'error', titulo: 'Persona no registrada', detalle: `${noEncontrado.mensaje} El código o documento ${noEncontrado.valor ? `"${noEncontrado.valor}" ` : ''}no pertenece a ningún estudiante.` }
    : !resultado
      ? null
      : resultado.registrado
        ? {
            tono: 'exito',
            titulo: 'Ingreso registrado',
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
                      detalle: `Ingresó a las ${resultado.ingreso_previo.hora ?? '—'}${resultado.ingreso_previo.registrado_por ? `, registrado por ${resultado.ingreso_previo.registrado_por}` : ''}${resultado.ingreso_previo.ambiente ? `, en ${resultado.ingreso_previo.ambiente}` : ''}.`,
                    }
                  : habilitado && enOtroExamen
                    ? { tono: 'aviso', titulo: 'Está rindiendo otro examen', detalle: 'No puede ingresar a dos exámenes a la vez.' }
                    : habilitado
                      ? { tono: 'pendiente', titulo: 'Habilitado', detalle: 'Identidad verificada. Falta registrar su ingreso.' }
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
                {`${ex.tipo ? `${ex.tipo} de ` : ''}${ex.asignatura} — ${ex.fecha} ${ex.hora} — ${ex.ambiente}`}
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
              {/* Observacion de la licenciada: en el celular la lista corta el nombre; aqui se
                  ve completo. */}
              <div className="mt-3 flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-0 break-words text-sm font-semibold text-gray-800">{examenElegido.asignatura}</p>
                <Link
                  to={`/reportes/monitoreo?examen=${examenId}`}
                  className="shrink-0 text-xs font-semibold text-kairos-700 hover:underline"
                >
                  Ver monitoreo
                </Link>
              </div>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                {examenElegido.tipo && (
                  <span className="rounded-full bg-kairos-gradient px-3 py-1 font-semibold text-white">{examenElegido.tipo}</span>
                )}
                <span className="rounded-full bg-gray-100 px-3 py-1 text-gray-700">{examenElegido.hora}</span>
                <span className="rounded-full bg-gray-100 px-3 py-1 text-gray-700">{examenElegido.ambiente}</span>
                {/* Terminado (por su duracion o con "Terminar examen"), el estado cambia en el momento. */}
                {examenElegido.estado && (
                  <span className="rounded-full bg-kairos-50 px-3 py-1 font-medium text-kairos-700 capitalize">
                    {resumen.ventana?.terminado ? 'finalizado' : examenElegido.estado}
                  </span>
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

        {/* Prueba con la licenciada: terminado el examen ya no se verifica ni registra. */}
        {puedeRegistrar && examenTerminado && (
          <div className="border-t border-gray-100 p-5">
            <p className="rounded-lg border border-gray-300 bg-gray-50 px-4 py-3 text-sm text-gray-700">
              El examen terminó a las <b>{resumen.ventana.fin}</b>. Ya no se pueden verificar ni registrar ingresos.
            </p>
          </div>
        )}

        {/* Metodo de verificacion */}
        {puedeRegistrar && !examenTerminado && (
          <form ref={formRef} onSubmit={enviar} noValidate className="border-t border-gray-100 p-5">
            {/* Metodo de verificacion: dos botones grandes y bien marcados (se ven claro en el celular,
                en modo claro y oscuro). El elegido va relleno con el color de Kairos. */}
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Verificar con</p>
            <div className="grid grid-cols-2 gap-2.5 mb-4 sm:max-w-md" role="tablist" aria-label="Método de verificación">
              {METODOS.map((m) => {
                const activo = metodo === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={activo}
                    onClick={() => cambiarMetodo(m.id)}
                    className={`flex flex-col items-center justify-center gap-1 text-center leading-tight rounded-xl border-2 px-2 py-2.5 text-[13px] font-semibold transition sm:flex-row sm:gap-2 sm:px-3 sm:py-3 sm:text-sm ${
                      activo
                        ? 'border-transparent bg-kairos-gradient text-white shadow-glow'
                        : 'border-gray-300 bg-white text-gray-700 hover:border-kairos-300 hover:bg-kairos-50'
                    }`}
                  >
                    <span className="shrink-0"><IconoMetodo id={m.id} size={20} /></span>
                    <span>{m.etiqueta}</span>
                  </button>
                );
              })}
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
                    placeholder={porRegistrar ? 'Primero registra el ingreso de abajo' : 'Código universitario, CI o nombre'}
                    readOnly={porRegistrar}
                    value={valor}
                    onChange={(e) => setValor(limpiarValor(metodo, e.target.value))}
                    autoComplete="off"
                    autoFocus
                    maxLength={60}
                  />
                </div>
              ) : (
                <p className="flex-1 self-center text-sm text-gray-500">
                  {porRegistrar
                    ? 'Primero registra el ingreso de abajo o toca “Nueva verificación”.'
                    : 'Presiona “Escanear QR” y muestra el código a la cámara.'}
                </p>
              )}
              {/* Con un ingreso por registrar no se muestra "Verificar": asi no se pasa al siguiente
                  estudiante sin registrar al anterior. */}
              {!porRegistrar && (
                <button
                  type="submit"
                  disabled={verificando || buscandoNombre}
                  className="bg-exito text-white text-sm font-medium rounded-lg px-6 py-2.5 disabled:opacity-60"
                >
                  {verificando || buscandoNombre ? 'Buscando...' : metodo === 'qr' ? 'Escanear QR' : 'Verificar'}
                </button>
              )}
              <button
                type="button"
                onClick={nuevaVerificacion}
                className="border border-gray-300 text-gray-700 text-sm font-medium rounded-lg px-5 py-2.5 hover:bg-gray-50"
              >
                Nueva verificación
              </button>
            </div>
            {errores.valor && <p className="text-red-500 text-xs mt-1.5">{errores.valor}</p>}

            {/* Varios estudiantes con ese nombre: se elige uno (primero los habilitados del examen). */}
            {candidatos && (
              <div className="mt-4 rounded-xl border border-kairos-200 bg-kairos-50 p-3">
                <p className="mb-2 px-1 text-sm font-semibold text-kairos-800">
                  {candidatos.lista.length === 8 ? 'Varios' : candidatos.lista.length} estudiantes con &quot;{candidatos.texto}&quot;. Elige uno:
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {candidatos.lista.map((est) => (
                    <button
                      key={est.id}
                      type="button"
                      onClick={() => elegirCandidato(est)}
                      className="flex w-full min-w-0 items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-left transition hover:border-kairos-300 hover:bg-kairos-50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold leading-snug text-gray-800">{est.nombre}</span>
                        <span className="block break-words text-xs text-gray-500">
                          {est.codigo}, CI {est.documento || 'no registrado'}
                          {est.carrera ? `, ${est.carrera}` : ''}
                        </span>
                      </span>
                      {est.habilitado ? (
                        <span className="shrink-0 rounded-full border border-green-300 bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">Habilitado</span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-gray-300 bg-gray-50 px-2 py-0.5 text-[11px] font-semibold text-gray-600">No habilitado</span>
                      )}
                    </button>
                  ))}
                </div>
                {candidatos.lista.length === 8 && (
                  <p className="mt-2 px-1 text-xs text-gray-500">Se muestran los 8 primeros. Escribe también el apellido para afinar la búsqueda.</p>
                )}
              </div>
            )}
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
              {estado.tono === 'exito' || estado.tono === 'pendiente' ? <CheckIcon size={22} /> : estado.tono === 'aviso' ? <AlertaIcon size={22} /> : <XIcon size={22} />}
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
                {riesgoActual.incidencia ? 'Incidencia registrada' : 'En la central de riesgos: registrar incidencia'}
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
                  <p className="font-semibold text-gray-800">
                    <span className="mr-1.5">{resultado.estudiante.nombre_completo}</span>
                    {/* Llego despues de "Iniciar examen": solo una etiqueta (la incidencia se guarda sola). */}
                    {minutosTarde > 0 && (
                      <span className="inline-block whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 align-middle text-[11px] font-semibold text-amber-800">
                        Tardío ({minutosTarde} min)
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-gray-500">
                    {resultado.estudiante.codigo_universitario}, CI {resultado.estudiante.documento_identidad || 'no registrado'}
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
                    <span className="font-semibold">Otro examen:</span> {resultado.otro_examen.asignatura}, {resultado.otro_examen.fecha} a las{' '}
                    {resultado.otro_examen.hora}
                    {resultado.otro_examen.ambiente ? `, ${resultado.otro_examen.ambiente}` : ''}. Ingresó a las{' '}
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
                      <p className="text-xs text-amber-800 mt-1">{observacion.length}/300. La hora de salida se toma del servidor.</p>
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
                  {resultado.examen.tipo ? `${resultado.examen.tipo} de ` : ''}
                  {resultado.examen.asignatura}, {resultado.examen.fecha} a las {resultado.examen.hora}, {resultado.examen.ambiente}
                </p>
                {/* El boton solo aparece cuando el ingreso se puede registrar. */}
                {!resultado.registrado && habilitado && !yaIngreso && !bloqueadoPorSituacion && !bloqueo && (
                  <button
                    ref={botonRegistrarRef}
                    type="button"
                    onClick={registrarIngreso}
                    disabled={!botonActivo}
                    className={`text-sm font-medium rounded-lg px-6 py-2.5 ${
                      !botonActivo ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-exito text-white'
                    }`}
                  >
                    {registrando
                      ? 'Registrando...'
                      : enOtroExamen && conSalida
                        ? 'Registrar salida e ingreso'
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
              {resumen.ventana?.tardios > 0 && `, ${resumen.ventana.tardios} ${resumen.ventana.tardios === 1 ? 'tardío' : 'tardíos'}`}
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
                {resumen.ultimos.slice(0, ULTIMOS_VISIBLES).map((i) => (
                  <tr key={i.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2 whitespace-nowrap font-medium text-gray-700">{i.hora}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {i.minutos_tarde > 0 ? (
                        <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                          Tardío ({i.minutos_tarde} min)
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

      {/* HU-26 + Sprint 4 (observacion 9): CENTRAL DE RIESGOS del examen. Prueba con la
          licenciada: empieza oculta para no sobrecargar la pantalla. */}
      {examenId && (
        <div className="mb-5">
          <button
            type="button"
            onClick={() => setVerRiesgos((v) => !v)}
            aria-expanded={verRiesgos}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-gray-200 bg-gray-100 px-4 py-2.5 text-sm font-medium text-gray-600 transition hover:bg-gray-200"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className={`transition-transform ${verRiesgos ? 'rotate-180' : ''}`}
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
            {verRiesgos ? 'Ocultar central de riesgos del examen' : 'Ver central de riesgos del examen'}
            {intentos.length > 0 && (
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${totalAlto ? 'bg-red-600 text-white' : 'bg-white text-gray-700'}`}>
                {intentos.length}
              </span>
            )}
          </button>
        </div>
      )}
      {examenId && verRiesgos && (
        <div className="bg-white rounded-2xl border border-kairos-100/70 shadow-md p-5 mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <h2 className="text-lg font-semibold text-gray-800">Central de riesgos del examen</h2>
          </div>
          <p className="text-xs text-gray-500 mb-3">
            Intentos de ingreso que no corresponden, expulsiones y situaciones excepcionales del examen. No se pueden modificar ni
            eliminar. Las incidencias se registran en Incidencias &gt; Registrar incidencia.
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
          <div className="grid gap-2 sm:grid-cols-2 mb-3">
            <input
              className="input"
              placeholder="Buscar por código o nombre"
              value={filtroRiesgo.buscar}
              onChange={(e) => filtrar('buscar', e.target.value)}
              aria-label="Buscar en la central de riesgos"
            />
            <select className="input" aria-label="Nivel de riesgo" value={filtroRiesgo.nivel} onChange={(e) => filtrar('nivel', e.target.value)}>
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
                  <th className="px-3 py-2">Antecedentes</th>
                  <th className="px-3 py-2">Verificado por</th>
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
                  </tr>
                ))}
                {intentosFiltrados.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-4 text-center text-gray-400">
                      {intentos.length ? 'No hay intentos que coincidan con la búsqueda.' : 'No hay intentos registrados en este examen.'}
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
