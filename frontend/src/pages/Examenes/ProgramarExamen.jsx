import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../../api/client';
import { erroresCampos, primerError } from '../../api/errores';
import { useAuth } from '../../api/AuthContext';
import BotonesFormulario from '../../components/BotonesFormulario';
import Aviso, { useMensajeFlash } from '../../components/Aviso';
import { SelectorExamen, ambientesDeExamen } from '../../components/Selectores';
import { fechaDMA } from '../../api/formato';
import Encabezado from '../../components/Encabezado';
import { AlertaIcon } from '../../components/Iconos';

// Fecha (AAAA-MM-DD) y hora (HH:MM) actuales en la hora local del equipo.
function fechaHoy() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function horaAhora() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

// "C" -> "3er semestre (C)"
function nombreSemestre(nivel) {
  const n = 'ABCDEFGHIJ'.indexOf(nivel) + 1;
  if (n === 0) return 'Otras materias';
  const sufijo = { 1: 'er', 2: 'do', 3: 'er', 4: 'to', 5: 'to', 6: 'to', 7: 'mo', 8: 'vo', 9: 'no', 10: 'mo' }[n];
  return `${n}${sufijo} semestre (${nivel})`;
}

// "Edificio de aulas 690-693, FCyT - Campus Central UMSS" -> "Edificio de aulas 690-693".
// Orden natural: Aula 608, Aula 608A, Aula 609...
function agruparAmbientes(lista) {
  const grupos = {};
  [...lista]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))
    .forEach((a) => {
      const grupo = (a.ubicacion || 'Otros ambientes').split(',')[0].trim() || 'Otros ambientes';
      (grupos[grupo] ||= []).push(a);
    });
  return Object.entries(grupos).sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true }));
}

// Tipos de examen (los mismos de Examen::TIPOS en el backend).
export const TIPOS_EXAMEN = [
  ['primer_parcial', 'Primer parcial'],
  ['segundo_parcial', 'Segundo parcial'],
  ['examen_final', 'Examen final'],
  ['segunda_instancia', 'Segunda instancia'],
  ['ingreso_primera_opcion', 'Examen de ingreso - primera opción'],
  ['ingreso_segunda_opcion', 'Examen de ingreso - segunda opción'],
];

const FORM_INICIAL = {
  tipo: '',
  carreras: [''], // una o varias carreras que llevan la misma materia
  materia_id: '',
  fecha: '',
  hora_inicio: '',
  duracion_min: '',
  ambientes: [''],
  normas: '',
  responsables: [], // ids de docentes / administradores con quienes se comparte el examen
  personal_control: [], // ids del personal de control de ingreso asignado al examen
};

const ROL_PERSONAL_CONTROL = 'personal de control de ingreso';

// Titulo y descripcion de cada pantalla (cada accion tiene su propia pantalla del menu).
const TEXTOS = {
  registrar: { titulo: 'Programar examen', descripcion: 'Indica el tipo de examen, las carreras, la materia, la fecha, la hora, la duración, los ambientes, las normas, con quién compartirlo y el personal de control de ingreso.' },
  datos: { titulo: 'Datos del examen', descripcion: 'Información registrada del examen.' },
  editar: { titulo: 'Editar examen', descripcion: 'Selecciona el examen, modifica sus aulas, su duración, sus normas, con quién lo compartes o el personal de control y presiona "Guardar".' },
  eliminar: { titulo: 'Eliminar examen', descripcion: 'Selecciona el examen, revisa sus datos y presiona "Eliminar".' },
};

// HU-02 Programar examen, HU-08 Editar examen y HU-09 Eliminar examen: cada accion es una
// pantalla independiente del menu Examenes. Campos: Carrera, Materia, Fecha, Hora de inicio,
// Duracion, Ambientes y Normas del examen. "Datos del examen" se abre desde la Lista de
// examenes (clic en la asignatura) y solo muestra los datos.
export default function ProgramarExamen({ modo = 'registrar' }) {
  const { id } = useParams();
  const editando = Boolean(id);
  const { tiene, usuario } = useAuth();
  const navigate = useNavigate();
  const [estadoExamen, setEstadoExamen] = useState(null);
  const [resumen, setResumen] = useState(null); // examen seleccionado (Editar / Eliminar)
  const [original, setOriginal] = useState(null); // fecha y hora con que se abrio la edicion
  const [error, setError] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [materias, setMaterias] = useState([]);
  const [carreras, setCarreras] = useState([]);
  // Materia del examen abierto (puede estar desactivada y no venir en la lista).
  const [materiaExamen, setMateriaExamen] = useState(null);
  const [ambientes, setAmbientes] = useState([]);
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);
  // Presentacion final: cada examen pertenece a quien lo creo. Solo el, los usuarios con quienes
  // lo compartio y los administradores lo modifican; eliminar, solo el creador o un administrador.
  const [permisosExamen, setPermisosExamen] = useState({ gestionar: true, eliminar: true });
  const [creador, setCreador] = useState(null);
  const [compartidoCon, setCompartidoCon] = useState([]); // [{id, nombre_completo}]
  const [personalAsignado, setPersonalAsignado] = useState([]); // [{id, nombre_completo}]
  const [usuariosDisponibles, setUsuariosDisponibles] = useState([]); // listas "Compartir con"

  const [mensaje, setMensaje] = useMensajeFlash();
  const [form, setForm] = useState(FORM_INICIAL);
  const [formOriginal, setFormOriginal] = useState(null);
  // Sprint 4 (observaciones 2 y 8): examen ya registrado con la misma asignatura, fecha y hora.
  const [duplicado, setDuplicado] = useState(null);
  // La alerta del examen duplicado se muestra como ventana (modal) encima de la pantalla.
  // Si se cierra, queda un aviso corto para volver a abrirla; se vuelve a abrir sola si se
  // detecta otro examen duplicado o si se presiona "Guardar".
  const [alertaAbierta, setAlertaAbierta] = useState(false);
  const claveDuplicado = duplicado ? String(duplicado.id) : '';
  useEffect(() => {
    setAlertaAbierta(Boolean(claveDuplicado));
  }, [claveDuplicado]);
  // Sprint 4 (observacion 14): registros que impiden eliminar el examen.
  const [bloqueoEliminar, setBloqueoEliminar] = useState(null); // null = sin consultar; [] = se puede

  // Aviso anticipado: al completar asignatura, fecha y hora se consulta si ya existe un
  // examen igual, para sugerir editarlo (por ejemplo, agregarle aulas) en lugar de duplicarlo.
  useEffect(() => {
    if (modo !== 'registrar' || !form.materia_id || !form.fecha || !form.hora_inicio) {
      setDuplicado(null);
      return undefined;
    }
    let vigente = true;
    const espera = setTimeout(() => {
      api
        .get('/examenes-duplicado', {
          params: {
            materia_id: form.materia_id,
            fecha: form.fecha,
            hora_inicio: form.hora_inicio,
            duracion_min: form.duracion_min || undefined,
          },
        })
        .then((res) => vigente && setDuplicado(res.data.duplicado))
        .catch(() => vigente && setDuplicado(null));
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [modo, form.materia_id, form.fecha, form.hora_inicio, form.duracion_min]);

  // Al elegir otro registro se limpian los mensajes y errores anteriores.
  useEffect(() => {
    if (!id) return;
    setMensaje('');
    setError('');
    setErrores({});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // "Cancelar": en "Registrar" descarta los datos ingresados y redirige a la pantalla de
  // Inicio; en "Editar examen" y "Eliminar examen" descarta los cambios y vuelve a la
  // seleccion del registro.
  function cancelar() {
    setErrores({});
    if (modo === 'editar' || modo === 'eliminar') {
      // Descarta los cambios y vuelve a la seleccion del registro.
      navigate(`/examenes/${modo}`);
      return;
    }
    setForm(FORM_INICIAL);
    navigate('/');
  }

  // HU-08: se cargan los datos del examen a editar.
  useEffect(() => {
    if (!editando) return;
    setResumen(null);
    api
      .get(`/examenes/${id}`)
      .then(({ data: ex }) => {
        const fecha = String(ex.fecha ?? '').slice(0, 10);
        const hora = String(ex.hora_inicio ?? '').slice(0, 5);
        const ids = ex.ambientes?.length ? ex.ambientes.map((a) => String(a.id)) : [String(ex.ambiente_id ?? '')];
        const normas = (ex.normas ?? [])
          .filter((n) => !n.estudiante_id)
          .map((n) => n.descripcion)
          .join('\n');
        const datos = {
          tipo: ex.tipo ?? '',
          carreras: ex.carreras?.length
            ? ex.carreras.map((c) => String(c.id))
            : [String(ex.carrera_id ?? ex.materia?.carrera_id ?? '')],
          materia_id: String(ex.materia_id ?? ''),
          fecha,
          hora_inicio: hora,
          duracion_min: String(ex.duracion_min ?? ''),
          ambientes: ids.length ? ids : [''],
          normas,
          responsables: (ex.responsables ?? []).map((u) => u.id),
          personal_control: (ex.personal_control ?? []).map((u) => u.id),
        };
        setForm(datos);
        setMateriaExamen(ex.materia ?? null);
        setCreador(ex.creador ?? null);
        setCompartidoCon(ex.responsables ?? []);
        setPersonalAsignado(ex.personal_control ?? []);
        setPermisosExamen({ gestionar: ex.puede_gestionar !== false, eliminar: ex.puede_eliminar !== false });
        setFormOriginal(datos);
        setOriginal({ fecha, hora });
        setEstadoExamen(ex.estado_actual ?? ex.estado);
        setResumen({
          titulo: [ex.tipo_nombre, ex.materia?.nombre ?? 'Examen'].filter(Boolean).join(' de '),
          detalle: `${fechaDMA(fecha)} ${hora}, ${ambientesDeExamen(ex)}, ${ex.estado_actual ?? ex.estado}`,
        });
      })
      .catch((err) => setError(primerError(err, 'No se pudo cargar el examen.')));
  }, [id, editando]);

  // Sprint 4 (observacion 14): un examen solo se elimina si no tiene inscritos,
  // habilitaciones, ingresos, intentos, expulsiones ni incidencias.
  useEffect(() => {
    setBloqueoEliminar(null);
    if (modo !== 'eliminar' || !editando) return;
    api
      .get(`/examenes/${id}/eliminable`)
      .then((res) => setBloqueoEliminar(res.data.registros ?? []))
      .catch(() => setBloqueoEliminar([]));
  }, [modo, id, editando]);

  // HU-09: en la pantalla "Eliminar examen" se elimina (solo si no tiene registros asociados).
  async function eliminarExamen() {
    if (!confirm('¿Eliminar este examen? Se borrará definitivamente junto con sus normas y aulas asignadas.')) return;
    setCancelando(true);
    setError('');
    try {
      await api.delete(`/examenes/${id}`);
      navigate('/examenes/eliminar', { state: { mensaje: 'Examen eliminado con éxito.' } });
    } catch (err) {
      setError(primerError(err, 'No se pudo eliminar el examen.'));
    } finally {
      // Se libera el boton para poder eliminar otro registro sin recargar la pagina.
      setCancelando(false);
    }
  }

  // HU-08 (criterio 12): un examen en curso o finalizado ya no se puede editar, solo eliminar.
  const cerrado = ['en curso', 'finalizado', 'cancelado'].includes(estadoExamen);
  // Examen de otro docente que no lo compartio con este usuario: solo se puede ver.
  const ajeno = editando && !permisosExamen.gestionar;
  const soloLectura = modo === 'datos' || modo === 'eliminar' || (modo === 'editar' && (cerrado || ajeno));
  // Sprint 4 (observacion 13): al editar solo se cambian las aulas, la duracion y las normas.
  const datosFijos = soloLectura || modo === 'editar';

  useEffect(() => {
    // Cada materia trae las carreras en cuyo plan está y su semestre en cada una.
    api.get('/materias', { params: { con_carreras: 1 } }).then((res) => setMaterias(res.data));
    api.get('/carreras').then((res) => setCarreras(res.data)).catch(() => setCarreras([]));
    api.get('/ambientes').then((res) => setAmbientes(res.data));
  }, []);

  // Docentes y administradores con quienes se puede compartir el examen.
  useEffect(() => {
    if (modo !== 'registrar' && modo !== 'editar') return;
    api.get('/examenes-responsables').then((res) => setUsuariosDisponibles(res.data)).catch(() => setUsuariosDisponibles([]));
  }, [modo]);

  // campo: 'responsables' (docentes y administradores) o 'personal_control'.
  function alternarUsuario(campo, usuarioId) {
    setForm((f) => ({
      ...f,
      [campo]: f[campo].includes(usuarioId)
        ? f[campo].filter((x) => x !== usuarioId)
        : [...f[campo], usuarioId],
    }));
  }

  const docentesYAdministradores = usuariosDisponibles.filter((u) => u.rol !== ROL_PERSONAL_CONTROL);
  const personalDeControl = usuariosDisponibles.filter((u) => u.rol === ROL_PERSONAL_CONTROL);
  const errorDe = (campo) => errores[campo] || Object.entries(errores).find(([c]) => c.startsWith(`${campo}.`))?.[1];

  // "Compartir con" plegado; se abre solo si hay un error en esas listas.
  const [verCompartir, setVerCompartir] = useState(false);
  const compartirAbierto = verCompartir || Boolean(errorDe('responsables') || errorDe('personal_control'));
  const nDocentes = soloLectura ? compartidoCon.length : form.responsables.length;
  const nPersonal = soloLectura ? personalAsignado.length : form.personal_control.length;
  const totalCompartido = nDocentes + nPersonal;
  const resumenCompartido = [
    nDocentes ? `${nDocentes} docente${nDocentes === 1 ? '' : 's'} o administrador${nDocentes === 1 ? '' : 'es'}` : '',
    nPersonal ? `${nPersonal} de control de ingreso` : '',
  ]
    .filter(Boolean)
    .join(' y ');

  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  // Carreras elegidas (sin las filas vacias) y si una materia esta en el plan de todas ellas.
  const carrerasElegidas = form.carreras.filter(Boolean);
  const idsCarreras = (m) => (m?.carreras ?? []).map((c) => String(c.id));
  const enTodas = (m, lista) => lista.every((id) => idsCarreras(m).includes(id));
  const materiaElegida = materias.find((m) => String(m.id) === form.materia_id);

  // Al cambiar las carreras se limpia la materia si ya no la llevan todas.
  function cambiarCarreras(lista) {
    setForm((f) => {
      const elegidas = lista.filter(Boolean);
      const materia = materias.find((m) => String(m.id) === f.materia_id);
      const sigue = materia && elegidas.length && enTodas(materia, elegidas);
      return { ...f, carreras: lista, materia_id: sigue ? f.materia_id : '' };
    });
  }
  const cambiarCarrera = (indice, valor) => cambiarCarreras(form.carreras.map((c, i) => (i === indice ? valor : c)));
  const agregarCarrera = () => setForm((f) => ({ ...f, carreras: [...f.carreras, ''] }));
  const quitarCarrera = (indice) => cambiarCarreras(form.carreras.filter((_, i) => i !== indice));

  // Materias que llevan TODAS las carreras elegidas, agrupadas por semestre de la primera.
  const semestreEn = (m) => m.carreras?.find((c) => String(c.id) === carrerasElegidas[0])?.pivot?.nivel ?? m.nivel;
  const materiasDeCarrera = (carrerasElegidas.length ? materias.filter((m) => enTodas(m, carrerasElegidas)) : [])
    .concat(
      materiaExamen && carrerasElegidas.length && !materias.some((m) => m.id === materiaExamen.id && enTodas(m, carrerasElegidas))
        ? [{ ...materiaExamen, nivel: null }]
        : []
    )
    .sort((a, b) => (semestreEn(a) || 'Z').localeCompare(semestreEn(b) || 'Z') || a.nombre.localeCompare(b.nombre));
  const gruposDeMaterias = Object.entries(
    materiasDeCarrera.reduce((grupos, m) => {
      (grupos[nombreSemestre(semestreEn(m))] ||= []).push(m);
      return grupos;
    }, {})
  );
  // Carreras activas; al ver un examen también las suyas aunque se hayan desactivado.
  const carrerasDisponibles = carreras.filter((c) => c.activo !== false || form.carreras.includes(String(c.id)));
  // Opciones de cada fila: sin las carreras ya elegidas en otras filas. En las filas agregadas,
  // si ya hay una materia, solo las carreras que también la llevan (examen compartido).
  const opcionesCarrera = (indice) =>
    carrerasDisponibles.filter((c) => {
      const id = String(c.id);
      if (form.carreras.some((x, i) => i !== indice && x === id)) return false;
      if (indice > 0 && materiaElegida) return idsCarreras(materiaElegida).includes(id);
      return true;
    });
  const puedeAgregarCarrera =
    !datosFijos && carrerasElegidas.length === form.carreras.length && opcionesCarrera(form.carreras.length).length > 0;
  const errorCarrera = Object.entries(errores).find(([clave]) => clave.startsWith('carrera'))?.[1];

  // Un examen puede tomarse en varios ambientes (mismo patrón que las carreras del estudiante).
  function cambiarAmbiente(indice, valor) {
    setForm((f) => ({ ...f, ambientes: f.ambientes.map((a, i) => (i === indice ? valor : a)) }));
  }

  function agregarAmbiente() {
    setForm((f) => ({ ...f, ambientes: [...f.ambientes, ''] }));
  }

  function quitarAmbiente(indice) {
    setForm((f) => ({ ...f, ambientes: f.ambientes.filter((_, i) => i !== indice) }));
  }

  const errorAmbiente = Object.entries(errores).find(([clave]) => clave.startsWith('ambiente'))?.[1];
  const hayAmbientesSinUsar = ambientes.some((a) => !form.ambientes.includes(String(a.id)));
  const capacidadTotal = ambientes
    .filter((a) => form.ambientes.includes(String(a.id)))
    .reduce((total, a) => total + Number(a.capacidad_maxima || 0), 0);

  async function handleSubmit(e) {
    e.preventDefault();
    setErrores({});
    setError('');
    setMensaje('');

    // No se permite una fecha pasada, ni una hora pasada o igual a la actual
    // (al editar, solo si se cambio la fecha o la hora).
    const hoy = fechaHoy();
    const sinCambioHorario = editando;
    if (!sinCambioHorario && form.fecha && form.fecha < hoy) {
      setErrores({ fecha: ['La fecha del examen no puede ser anterior a la fecha actual.'] });
      return;
    }
    if (!sinCambioHorario && form.fecha === hoy && form.hora_inicio && form.hora_inicio <= horaAhora()) {
      setErrores({ hora_inicio: ['La hora de inicio debe ser posterior a la hora actual.'] });
      return;
    }

    setGuardando(true);

    const payload = {
      tipo: form.tipo,
      carreras: carrerasElegidas.map(Number),
      carrera_id: carrerasElegidas[0] ? Number(carrerasElegidas[0]) : '',
      materia_id: form.materia_id,
      ambientes: form.ambientes.filter(Boolean).map(Number),
      fecha: form.fecha,
      hora_inicio: form.hora_inicio,
      duracion_min: form.duracion_min,
      normas: form.normas.trim()
        ? [{ tipo: 'general', descripcion: form.normas.trim() }]
        : [],
      responsables: form.responsables,
      personal_control: form.personal_control,
    };

    try {
      if (editando) {
        // Solo se envian los datos que se pueden modificar (aulas, duracion, normas y con
        // quien se comparte).
        const { data: actualizado } = await api.put(`/examenes/${id}`, {
          ambientes: payload.ambientes,
          duracion_min: payload.duracion_min,
          normas: payload.normas,
          responsables: payload.responsables,
          personal_control: payload.personal_control,
        });
        setCompartidoCon(actualizado?.responsables ?? []);
        setPersonalAsignado(actualizado?.personal_control ?? []);
        // Vuelve a mostrar los datos (ya guardados) sin poder modificarlos.
        setFormOriginal(form);
        setOriginal({ fecha: form.fecha, hora: form.hora_inicio });
        setMensaje('Examen actualizado con éxito.');
        return;
      }
      await api.post('/examenes', payload);
      // El sistema muestra el mensaje y deja el formulario listo para programar otro examen.
      setForm(FORM_INICIAL);
      setDuplicado(null);
      setMensaje('Examen registrado con éxito.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err?.response?.status === 409 && err.response.data?.duplicado) {
        // Examen duplicado: no se registra y se muestra la alerta con la opcion de editarlo.
        setDuplicado(err.response.data.duplicado);
        setAlertaAbierta(true);
      } else {
        const campos = erroresCampos(err);
        setErrores(campos);
        // Si el error no pertenece a un campo (por ejemplo, el registro fue eliminado en otra
        // ventana), se muestra el mensaje del sistema arriba de la pantalla.
        if (Object.keys(campos).length === 0) {
          setError(primerError(err, 'No se pudo guardar el examen.'));
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    } finally {
      setGuardando(false);
    }
  }

  return (
    // Sin registro elegido en Editar / Eliminar se muestra la tabla de seleccion (mas ancha).
    <div className={(modo === 'editar' || modo === 'eliminar') && !editando ? 'max-w-5xl' : 'max-w-2xl'}>
      <Encabezado
        icono={<CalendarIcon />}
        titulo={TEXTOS[modo].titulo}
        descripcion={TEXTOS[modo].descripcion}
      />

      <Aviso mensaje={mensaje} onCerrar={() => setMensaje('')} />
      <Aviso mensaje={error} tipo="error" onCerrar={() => setError('')} />
      {modo === 'registrar' && duplicado && !alertaAbierta && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          <span>Ya existe un examen de esta materia en ese horario.</span>
          <button type="button" onClick={() => setAlertaAbierta(true)} className="font-medium underline hover:text-amber-700">
            Ver aviso
          </button>
        </div>
      )}
      {modo === 'registrar' && duplicado && alertaAbierta && (
        <AlertaDuplicado
          duplicado={duplicado}
          puedeVer={tiene('examenes.ver')}
          onEditar={() => navigate(`/examenes/editar/${duplicado.id}`)}
          onVer={() => navigate(`/examenes/datos/${duplicado.id}`)}
          onCerrar={() => setAlertaAbierta(false)}
        />
      )}
      {editando && ajeno && modo === 'editar' && (
        <p role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          Este examen lo creó {creador?.nombre_completo ?? 'otro usuario'} y no está compartido contigo: solo puedes ver sus
          datos. Pídele que te agregue en &quot;Compartir con&quot; si necesitas modificarlo.
        </p>
      )}
      {editando && modo === 'eliminar' && !permisosExamen.eliminar && (
        <p role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          Solo {creador?.nombre_completo ?? 'el docente que creó el examen'} o un administrador pueden eliminar este examen.
        </p>
      )}
      {editando && cerrado && modo !== 'eliminar' && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Este examen está {estadoExamen}: ya no se puede editar, solo eliminar.
        </p>
      )}
      {(modo === 'editar' || modo === 'eliminar') && (
        <SelectorExamen modo={modo} seleccionado={editando ? (resumen ?? { titulo: 'Cargando...' }) : null} />
      )}

      {(modo === 'registrar' || editando) && (
        <>
          {modo === 'eliminar' && bloqueoEliminar?.length > 0 && (
            <p role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
              <span className="font-semibold">No se puede eliminar este examen</span> porque tiene registros asociados:{' '}
              {bloqueoEliminar.join(', ')}. Solo se elimina un examen sin estudiantes inscritos, habilitaciones, ingresos,
              intentos de ingreso ni incidencias.
            </p>
          )}
          {modo === 'eliminar' && permisosExamen.eliminar && bloqueoEliminar?.length === 0 && (
            <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              Revisa los datos antes de eliminar. El examen no tiene estudiantes inscritos ni otros registros: se borrará
              definitivamente junto con sus normas y aulas asignadas.
            </p>
          )}
          {modo === 'editar' && !cerrado && !ajeno && (
            <p className="mb-4 rounded-lg border border-kairos-200 bg-kairos-50 px-4 py-3 text-sm text-kairos-800">
              Solo se pueden modificar las aulas (ambientes), la duración, las normas del examen, con quién lo compartes y el personal de control de ingreso. El
              tipo de examen, las carreras, la materia, la fecha y la hora de inicio no se modifican.
            </p>
          )}

      <form onSubmit={handleSubmit} noValidate className="bg-white rounded-xl border border-kairos-100/70 shadow-md p-6 space-y-5">
        <fieldset disabled={soloLectura} className="space-y-5">
        <Campo label="Tipo de examen" icon={<DocIcon />} error={errores.tipo}>
          <select className="input" value={form.tipo} disabled={datosFijos} onChange={(e) => set('tipo', e.target.value)}>
            <option value="">{editando && !form.tipo ? 'Sin tipo (examen registrado antes del cambio)' : 'Seleccione el tipo de examen'}</option>
            {TIPOS_EXAMEN.map(([valor, nombre]) => (
              <option key={valor} value={valor}>{nombre}</option>
            ))}
          </select>
        </Campo>

        <Campo label={form.carreras.length > 1 ? 'Carreras' : 'Carrera'} icon={<CapIcon />} error={errorCarrera}>
          <div className="space-y-2">
            {form.carreras.map((elegida, indice) => (
              <div key={indice} className="flex items-center gap-2">
                <select className="input" value={elegida} disabled={datosFijos} onChange={(e) => cambiarCarrera(indice, e.target.value)}>
                  <option value="">{indice === 0 ? 'Seleccione una carrera' : 'Seleccione otra carrera'}</option>
                  {opcionesCarrera(indice).map((c) => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                </select>
                {form.carreras.length > 1 && !datosFijos && (
                  <button
                    type="button"
                    onClick={() => quitarCarrera(indice)}
                    aria-label="Quitar carrera"
                    className="shrink-0 text-gray-400 hover:text-red-600 text-lg leading-none px-2"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
            {puedeAgregarCarrera && (
              <button type="button" onClick={agregarCarrera} className="text-sm font-medium text-kairos-700 hover:underline">
                + Agregar otra carrera
              </button>
            )}
            {!datosFijos && form.carreras.length > 1 && (
              <p className="text-xs text-gray-500">Solo se muestran las materias que llevan todas las carreras elegidas.</p>
            )}
          </div>
        </Campo>


        <Campo label="Materia" icon={<BookIcon />} error={errores.materia_id}>
          <select
            className="input"
            value={form.materia_id}
            disabled={datosFijos || !carrerasElegidas.length}
            onChange={(e) => set('materia_id', e.target.value)}
          >
            <option value="">
              {!carrerasElegidas.length
                ? 'Primero seleccione la carrera'
                : materiasDeCarrera.length
                  ? 'Seleccione una materia'
                  : 'Las carreras elegidas no comparten materias'}
            </option>
            {gruposDeMaterias.map(([semestre, lista]) => (
              <optgroup key={semestre} label={semestre}>
                {lista.map((m) => (
                  <option key={m.id} value={m.id}>{m.sigla} - {m.nombre}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </Campo>

        <div className="grid grid-cols-2 gap-4">
          <Campo label="Fecha" icon={<CalendarIcon small />} error={errores.fecha}>
            <input
              type="date"
              disabled={datosFijos}
              className="input"
              min={fechaHoy()}
              value={form.fecha}
              onChange={(e) => set('fecha', e.target.value)}
            />
          </Campo>

          <Campo label="Hora de inicio" icon={<ClockIcon />} error={errores.hora_inicio}>
            <input type="time" className="input" value={form.hora_inicio} disabled={datosFijos} onChange={(e) => set('hora_inicio', e.target.value)} />
          </Campo>
        </div>

        <Campo label="Duración (minutos)" icon={<ClockIcon />} error={errores.duracion_min}>
          <input
            type="number"
            min="5"
            max="300"
            className="input"
            value={form.duracion_min}
            onChange={(e) => set('duracion_min', e.target.value)}
           
          />
        </Campo>

        <Campo label="Ambiente" icon={<PinIcon />} error={errorAmbiente}>
          <div className="space-y-2">
            {form.ambientes.map((seleccionado, indice) => (
              <div key={indice} className="flex items-center gap-2">
                <select
                  className="input"
                  value={seleccionado}
                  onChange={(e) => cambiarAmbiente(indice, e.target.value)}
                >
                  <option value="">Seleccione un ambiente</option>
                  {/* Agrupados por edificio o departamento (primera parte de la ubicación) */}
                  {agruparAmbientes(
                    ambientes.filter((a) => String(a.id) === seleccionado || !form.ambientes.includes(String(a.id)))
                  ).map(([grupo, lista]) => (
                    <optgroup key={grupo} label={grupo}>
                      {lista.map((a) => (
                        <option key={a.id} value={a.id}>{a.nombre} (cap. {a.capacidad_maxima})</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {form.ambientes.length > 1 && !soloLectura && (
                  <button
                    type="button"
                    onClick={() => quitarAmbiente(indice)}
                    aria-label="Quitar ambiente"
                    className="shrink-0 text-gray-400 hover:text-red-600 text-lg leading-none px-2"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between mt-2">
            {hayAmbientesSinUsar && !soloLectura ? (
              <button type="button" onClick={agregarAmbiente} className="text-sm text-kairos-600 font-medium">
                + Agregar otro ambiente
              </button>
            ) : (
              <span />
            )}
            {capacidadTotal > 0 && (
              <span className="text-xs text-gray-500">Capacidad total: {capacidadTotal} estudiantes</span>
            )}
          </div>
        </Campo>

        <Campo label="Normas del examen" icon={<DocIcon />} error={errores.normas || errores['normas.0.descripcion']}>
          <textarea
            className="input min-h-[90px]"
            placeholder="Normas generales que aplican a todos los estudiantes de este examen..."
            value={form.normas}
            onChange={(e) => set('normas', e.target.value)}
          />
        </Campo>

        {editando && (
          <Campo label="Creado por" icon={<UsersIcon />}>
            <p className="text-sm text-gray-700">{creador?.nombre_completo ?? 'Sin registro'}</p>
          </Campo>
        )}

        {/* Prueba con la licenciada: "Compartir con" plegado (como la central de riesgos del
            examen) para que el formulario no este tan cargado. Se abre con la flecha. */}
        <div>
          <button
            type="button"
            onClick={() => setVerCompartir((v) => !v)}
            aria-expanded={compartirAbierto}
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
              className={`transition-transform ${compartirAbierto ? 'rotate-180' : ''}`}
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
            Compartir con
            {totalCompartido > 0 && (
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-gray-700">{totalCompartido}</span>
            )}
          </button>
          {!compartirAbierto && totalCompartido > 0 && (
            <p className="mt-1.5 text-center text-xs text-gray-500">{resumenCompartido}</p>
          )}
        </div>

        {compartirAbierto && (
          <div className="space-y-5">
            <Campo label="Compartir con docentes y administradores (opcional)" icon={<UsersIcon />} error={errorDe('responsables')}>
              {soloLectura ? (
                <p className="text-sm text-gray-700">
                  {compartidoCon.length ? compartidoCon.map((u) => u.nombre_completo).join(', ') : 'No está compartido con nadie.'}
                </p>
              ) : (
                <CompartirCon
                  usuarios={docentesYAdministradores}
                  seleccionados={form.responsables}
                  // Al programar, el creador es el usuario actual; al editar, quien creo el examen.
                  creadorId={editando ? creador?.id : usuario?.id}
                  onAlternar={(id) => alternarUsuario('responsables', id)}
                  placeholder="Buscar docente o administrador por nombre o correo..."
                  vacio={(n) => (n
                    ? `Compartido con ${n} usuario${n === 1 ? '' : 's'}. `
                    : 'Si no eliges a nadie, solo tú y los administradores podrán modificar el examen. ')}
                  ayuda="Quienes reciban el examen pueden editarlo e inscribir, habilitar o importar estudiantes, pero no eliminarlo."
                />
              )}
            </Campo>

            <Campo label="Compartir con personal de control de ingreso" icon={<ShieldIcon />} error={errorDe('personal_control')}>
              {soloLectura ? (
                <p className="text-sm text-gray-700">
                  {personalAsignado.length
                    ? personalAsignado.map((u) => u.nombre_completo).join(', ')
                    : 'Sin personal de control asignado (solo un administrador puede hacer el control de ingreso).'}
                </p>
              ) : (
                <CompartirCon
                  usuarios={personalDeControl}
                  seleccionados={form.personal_control}
                  onAlternar={(id) => alternarUsuario('personal_control', id)}
                  placeholder="Buscar personal de control por nombre o correo..."
                  mostrarRol={false}
                  vacio={(n) => (n
                    ? `${n} persona${n === 1 ? '' : 's'} de control asignada${n === 1 ? '' : 's'}. `
                    : 'Sin personal asignado: ningún personal de control podrá hacer el control de ingreso de este examen, solo un administrador. ')}
                  ayuda="Solo el personal elegido ve este examen en Control de ingreso, Consultas e Incidencias."
                />
              )}
            </Campo>
          </div>
        )}
        </fieldset>

        <BotonesFormulario
          modo={modo}
          puedeGuardar={!cerrado && !ajeno}
          puedeEliminar={tiene('examenes.eliminar') && permisosExamen.eliminar && bloqueoEliminar?.length === 0}
          guardando={guardando}
          eliminando={cancelando}
          onCancelar={cancelar}
          onSalir={() => navigate('/examenes/lista')}
          onEliminar={eliminarExamen}
        />
      </form>
        </>
      )}
    </div>
  );
}

function Campo({ label, icon, error, children }) {
  return (
    <div>
      <label className="flex items-center gap-2 text-sm font-medium text-gray-600 mb-1">
        <span className="text-kairos-500">{icon}</span>
        {label}
      </label>
      {children}
      {error && <p className="text-xs text-red-600 mt-1">{error[0]}</p>}
    </div>
  );
}

// Lista de docentes y administradores con quienes se comparte el examen. Quien recibe el examen
// puede editarlo, inscribir, habilitar e importar estudiantes, pero no eliminarlo.
function CompartirCon({ usuarios, seleccionados, creadorId, onAlternar, placeholder, vacio, ayuda, mostrarRol = true }) {
  const [buscar, setBuscar] = useState('');
  const texto = buscar.trim().toLowerCase();
  const lista = usuarios
    .filter((u) => u.id !== creadorId)
    .filter((u) => !texto || `${u.nombre_completo} ${u.correo_electronico}`.toLowerCase().includes(texto));

  return (
    <div className="rounded-lg border border-gray-200">
      <div className="border-b border-gray-100 p-2">
        <input
          type="search"
          className="input"
          placeholder={placeholder}
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
        />
      </div>
      <ul className="max-h-48 overflow-y-auto divide-y divide-gray-50">
        {lista.length === 0 && <li className="px-3 py-2 text-sm text-gray-500">No se encontraron usuarios.</li>}
        {lista.map((u) => (
          <li key={u.id}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-kairos-50">
              <input type="checkbox" checked={seleccionados.includes(u.id)} onChange={() => onAlternar(u.id)} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-gray-800">{u.nombre_completo}</span>
                <span className="block text-xs text-gray-500">{u.correo_electronico}</span>
              </span>
              {mostrarRol && (
                <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs capitalize text-gray-600">{u.rol}</span>
              )}
            </label>
          </li>
        ))}
      </ul>
      <p className="border-t border-gray-100 px-3 py-2 text-xs text-gray-500">
        {vacio(seleccionados.length)}
        {ayuda}
      </p>
    </div>
  );
}

function ShieldIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function CalendarIcon({ small }) {
  const s = small ? 16 : 22;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 3" />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  );
}

function CapIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M22 10 12 5 2 10l10 5 10-5z" />
      <path d="M6 12v5c3 2 9 2 12 0v-5" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 21s-7-6.1-7-11a7 7 0 1 1 14 0c0 4.9-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

function DocIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M9 13h6M9 17h6" />
    </svg>
  );
}

// Sprint 4 (observacion 2): ventana de alerta encima de la pantalla cuando ya existe un examen
// de la misma asignatura, el mismo dia y en un horario que se cruza. Se cierra con "Cerrar",
// con la tecla Esc o haciendo clic fuera de la ventana.
function AlertaDuplicado({ duplicado, puedeVer, onEditar, onVer, onCerrar }) {
  useEffect(() => {
    const alPresionar = (e) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  }, [onCerrar]);

  return (
    <div
      className="fixed inset-0 z-50 bg-kairos-950/40 backdrop-blur-sm flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="titulo-duplicado"
      onClick={onCerrar}
    >
      <div
        className="bg-white rounded-xl shadow-2xl ring-1 ring-amber-200 w-full max-w-lg p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
            <AlertaIcon size={22} />
          </span>
          <div className="min-w-0">
            <h2 id="titulo-duplicado" className="text-lg font-semibold text-gray-800">
              Ya existe un examen de esta materia en ese horario
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              No se puede registrar otro examen igual. Si necesitas más aulas o cambiar sus datos, edita ese examen.
            </p>
          </div>
        </div>

        <dl className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 space-y-1">
          <div className="flex gap-2"><dt className="font-medium w-24 shrink-0">Materia</dt><dd>{duplicado.asignatura}</dd></div>
          <div className="flex gap-2"><dt className="font-medium w-24 shrink-0">Fecha</dt><dd>{duplicado.fecha}</dd></div>
          <div className="flex gap-2">
            <dt className="font-medium w-24 shrink-0">Hora</dt>
            <dd>{duplicado.hora}{duplicado.duracion ? ` (${duplicado.duracion} min)` : ''}</dd>
          </div>
          <div className="flex gap-2"><dt className="font-medium w-24 shrink-0">Ambientes</dt><dd>{duplicado.ambientes}</dd></div>
        </dl>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onCerrar}
            className="border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg px-4 py-2 text-sm font-medium"
          >
            Cerrar
          </button>
          {puedeVer && (
            <button
              type="button"
              onClick={onVer}
              className="border border-amber-400 text-amber-900 hover:bg-amber-50 rounded-lg px-4 py-2 text-sm font-medium"
            >
              Ver datos del examen
            </button>
          )}
          {duplicado.editable && (
            <button
              type="button"
              autoFocus
              onClick={onEditar}
              className="bg-amber-600 hover:bg-amber-700 text-white rounded-lg px-4 py-2 text-sm font-medium"
            >
              Ir a Editar examen
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
