import { useEffect, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../api/AuthContext';
import logo from '../assets/kairos-logo.png';
import {
  AlertaIcon,
  BuildingIcon,
  CalendarIcon,
  ClipboardCheckIcon,
  IdCardIcon,
  ReporteIcon,
  ShieldIcon,
  StudentIcon,
  UsersIcon,
} from '../components/Iconos';

// Presentacion final (observacion de la ingeniera): la pantalla de Inicio es una bienvenida
// profesional de Kairos Digital Systems S.R.L. (quienes somos, lo que logramos con el sistema y
// el equipo), en lugar del calendario y los accesos a cada modulo (que ya estan en el menu
// lateral). El calendario de examenes (HU-40) pasa a "Exámenes > Calendario de exámenes".

// Lo que el sistema resuelve (requerimientos de la propuesta tecnica, ya implementados).
const LOGROS = [
  {
    icon: StudentIcon,
    titulo: 'Gestión académica completa',
    texto: 'Estudiantes, ambientes y exámenes en un solo lugar, con inscripción, habilitación e importación de listas desde Excel.',
  },
  {
    icon: IdCardIcon,
    titulo: 'Verificación de identidad',
    texto: 'Código universitario, documento de identidad o código QR, con validación automática de la habilitación al examen.',
  },
  {
    icon: ClipboardCheckIcon,
    titulo: 'Control de ingreso en tiempo real',
    texto: 'Ingreso único por examen, verificación del ambiente y registro automático de la fecha y hora de cada estudiante.',
  },
  {
    icon: AlertaIcon,
    titulo: 'Central de riesgos',
    texto: 'Intentos de ingreso indebido con nivel de riesgo y reincidencia, expulsiones y situaciones excepcionales.',
  },
  {
    icon: ReporteIcon,
    titulo: 'Reportes confiables',
    texto: 'Asistencia, ausentismo, central de riesgos y estudiantes registrados, exportables a PDF y Excel.',
  },
  {
    icon: ShieldIcon,
    titulo: 'Seguridad y trazabilidad',
    texto: 'Roles y permisos por periodo, historial de operaciones, respaldos de la información y dominios de correo permitidos.',
  },
];

// Recorrido del proyecto (planificacion de la propuesta tecnica).
const HITOS = [
  { sprint: 'Sprint 0', fecha: '31/08 – 15/09', titulo: 'Planificación y diseño' },
  { sprint: 'Sprint 1', fecha: '17/09 – 29/09', titulo: 'Registro de estudiantes, exámenes y habilitaciones' },
  { sprint: 'Sprint 2', fecha: '01/10 – 13/10', titulo: 'Verificación de identidad y control de ingreso' },
  { sprint: 'Sprint 3', fecha: '15/10 – 03/11', titulo: 'Expulsiones, incidencias y reportes' },
  { sprint: 'Sprint 4', fecha: '05/11 – 24/11', titulo: 'Adaptación móvil, rendimiento y usabilidad' },
  { sprint: 'Sprint 5', fecha: '26/11 – 07/12', titulo: 'Pruebas, documentación y entrega final' },
];

const EQUIPO = [
  { nombre: 'Andy Ortuño Orozco', rol: 'Product Owner' },
  { nombre: 'Maicol Acuña Salazar', rol: 'Scrum Master' },
  { nombre: 'Maria Jose Torrico Arévalo', rol: 'Scrum Team' },
  { nombre: 'David Vasquez Ortuño', rol: 'Scrum Team' },
  { nombre: 'Beyda Skarlett Pizzo Galindo', rol: 'Scrum Team' },
];

// Datos del sistema hoy (solo los que el usuario puede ver segun sus permisos).
const DATOS = [
  {
    permiso: 'estudiantes.ver',
    icon: StudentIcon,
    texto: 'Estudiantes registrados',
    cargar: async () => (await api.get('/estudiantes', { params: { per_page: 1 } })).data.total ?? 0,
  },
  {
    permiso: 'examenes.ver',
    icon: CalendarIcon,
    texto: 'Exámenes programados',
    cargar: async () => (await api.get('/examenes', { params: { per_page: 1, estado: 'programado' } })).data.total ?? 0,
  },
  {
    permiso: 'ambientes.ver',
    icon: BuildingIcon,
    texto: 'Ambientes disponibles',
    cargar: async () => (await api.get('/ambientes')).data.length,
  },
  {
    permiso: 'usuarios.ver',
    icon: UsersIcon,
    texto: 'Usuarios del sistema',
    cargar: async () => (await api.get('/usuarios')).data.length,
  },
];

const iniciales = (nombre) =>
  nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

const capitalizar = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '');

function Dato({ dato }) {
  const [valor, setValor] = useState(null);
  useEffect(() => {
    let vigente = true;
    dato
      .cargar()
      .then((v) => vigente && setValor(v))
      .catch(() => vigente && setValor('—'));
    return () => {
      vigente = false;
    };
  }, [dato]);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-kairos-100/70 bg-white p-4 shadow-md sm:flex-row sm:items-center sm:gap-4 sm:p-5">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-kairos-50 text-kairos-700 sm:h-12 sm:w-12">
        <dato.icon size={22} />
      </div>
      <div className="min-w-0">
        <p className="text-3xl font-bold leading-none text-gray-800 tabular-nums">{valor ?? '…'}</p>
        <p className="mt-1.5 text-sm text-gray-500">{dato.texto}</p>
      </div>
    </div>
  );
}

function TituloSeccion({ etiqueta, titulo, texto }) {
  return (
    <div className="mb-5">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-kairos-600">{etiqueta}</p>
      <h2 className="mt-1 text-xl sm:text-2xl font-bold text-gray-800">{titulo}</h2>
      {texto && <p className="mt-1 text-sm text-gray-500 max-w-2xl">{texto}</p>}
    </div>
  );
}

export default function Home() {
  const { usuario, tiene } = useAuth();
  const nombre = usuario?.nombre_completo?.split(' ')[0] ?? '';
  const hoy = capitalizar(
    new Date().toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/La_Paz' })
  );
  const datos = DATOS.filter((d) => tiene(d.permiso));

  return (
    <div className="mx-auto max-w-6xl space-y-10">
      {/* Bienvenida */}
      <section className="relative overflow-hidden rounded-3xl border border-kairos-100/70 bg-white shadow-lg">
        <div className="inicio-brillo pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full" aria-hidden="true" />
        <div className="inicio-brillo pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full opacity-60" aria-hidden="true" />
        <div className="relative grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1.35fr_1fr]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-kairos-100 bg-kairos-50 px-3 py-1 text-xs font-semibold text-kairos-700">
              <span className="h-1.5 w-1.5 rounded-full bg-kairos-500" aria-hidden="true" />
              Sistema de Control de Ingreso a Exámenes Masivos
            </span>
            <h1 className="mt-5 text-3xl sm:text-4xl lg:text-[2.75rem] font-bold leading-tight text-gray-800">
              Bienvenido a <span className="texto-kairos">Kairos Digital Systems</span>
            </h1>
            <p className="mt-4 text-base sm:text-lg leading-relaxed text-gray-600">
              Hola{nombre ? `, ${nombre}` : ''}. Este sistema automatiza el registro, la verificación de identidad y el control de
              acceso de los estudiantes a los exámenes masivos, en tiempo real y desde cualquier dispositivo.
            </p>
            <div className="mt-6 flex flex-wrap gap-2 text-sm">
              <span className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-gray-600">
                <CalendarIcon size={16} />
                {hoy}
              </span>
              {usuario?.rol?.nombre && (
                <span className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-gray-600">
                  <ShieldIcon size={16} />
                  {capitalizar(usuario.rol.nombre)}
                </span>
              )}
            </div>
          </div>

          <div className="flex justify-center lg:justify-end">
            <div className="inicio-placa flex w-full max-w-sm items-center justify-center rounded-3xl p-8 sm:p-10">
              <img src={logo} alt="Kairos Digital Systems" className="w-full max-w-[280px] select-none" draggable="false" />
            </div>
          </div>
        </div>
      </section>

      {/* El sistema hoy */}
      {datos.length > 0 && (
        <section aria-label="El sistema hoy">
          <div className={`grid gap-4 ${datos.length === 1 ? 'max-w-md' : 'grid-cols-2'} ${datos.length >= 4 ? 'xl:grid-cols-4' : datos.length === 3 ? 'xl:grid-cols-3' : ''}`}>
            {datos.map((d) => (
              <Dato key={d.texto} dato={d} />
            ))}
          </div>
        </section>
      )}

      {/* Lo que logramos */}
      <section>
        <TituloSeccion
          etiqueta="Lo que logramos"
          titulo="Un sistema completo para cada examen masivo"
          texto="Todo lo que pedía el pliego de especificaciones, construido y probado sprint a sprint."
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {LOGROS.map((l) => (
            <article key={l.titulo} className="rounded-2xl border border-kairos-100/70 bg-white p-6 shadow-md transition hover:-translate-y-0.5 hover:shadow-lg">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-kairos-gradient text-white shadow-glow">
                <l.icon size={20} />
              </div>
              <h3 className="mt-4 font-semibold text-gray-800">{l.titulo}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-gray-500">{l.texto}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Recorrido del proyecto */}
      <section className="rounded-3xl border border-kairos-100/70 bg-white p-6 sm:p-8 shadow-md">
        <TituloSeccion
          etiqueta="Nuestro recorrido"
          titulo="De la planificación a la entrega final"
          texto="Seis sprints con Scrum, del 31 de agosto al 7 de diciembre de 2026, con una entrega revisada al final de cada uno."
        />
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {HITOS.map((h, i) => (
            <li key={h.sprint} className="relative rounded-2xl bg-kairos-50/60 p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-kairos-gradient text-xs font-bold text-white">{i}</span>
                <span className="text-xs font-semibold uppercase tracking-wide text-kairos-700">{h.sprint}</span>
              </div>
              <p className="mt-3 text-sm font-semibold leading-snug text-gray-800">{h.titulo}</p>
              <p className="mt-1 text-xs text-gray-500 tabular-nums">{h.fecha}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Quienes somos y equipo */}
      <section className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3 rounded-3xl border border-kairos-100/70 bg-white p-6 sm:p-8 shadow-md">
          <TituloSeccion etiqueta="Quiénes somos" titulo="Kairos Digital Systems S.R.L." />
          <p className="text-sm leading-relaxed text-gray-600">
            Somos una empresa especializada en el desarrollo de productos de software. Nos diferenciamos por aplicar un proceso de
            diseño e implementación riguroso, con soluciones de alto valor técnico y funcional orientadas a resolver problemas reales
            de gestión institucional.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-kairos-100 bg-kairos-50/60 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-kairos-700">Misión</p>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">
                Brindar soluciones tecnológicas innovadoras y de calidad, acompañando a nuestros clientes en la digitalización y
                optimización de sus procesos, con mejora continua y metodologías ágiles.
              </p>
            </div>
            <div className="rounded-2xl border border-kairos-100 bg-kairos-50/60 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-kairos-700">Visión</p>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">
                Ser una empresa de referencia en el desarrollo de software a nivel local, reconocida por la calidad, puntualidad y
                compromiso de sus soluciones.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 rounded-3xl border border-kairos-100/70 bg-white p-6 sm:p-8 shadow-md">
          <TituloSeccion etiqueta="Nuestro equipo" titulo="Cinco personas, un producto" />
          <ul className="space-y-3">
            {EQUIPO.map((p) => (
              <li key={p.nombre} className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-kairos-gradient text-sm font-semibold text-white">
                  {iniciales(p.nombre)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-800">{p.nombre}</p>
                  <p className="text-xs text-gray-500">{p.rol}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="flex flex-col items-center gap-1 border-t border-gray-200 pt-6 pb-2 text-center text-xs text-gray-400 sm:flex-row sm:justify-between sm:text-left">
        <p>© 2026 Kairos Digital Systems S.R.L. · Cochabamba, Bolivia</p>
        <p>Desarrollado con Laravel, React y PostgreSQL</p>
      </footer>
    </div>
  );
}
