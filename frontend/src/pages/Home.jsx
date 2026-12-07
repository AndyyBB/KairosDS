import { useEffect, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../api/AuthContext';
import logo from '../assets/kairos-logo.png';
import { CalendarIcon, ShieldIcon } from '../components/Iconos';

// Presentacion final (observacion de la ingeniera): la pantalla de Inicio es una pagina de
// bienvenida de Kairos Digital Systems S.R.L., con fondo blanco que se funde con el menu
// lateral (sin tarjetas ni accesos a los modulos, que ya estan en el menu). El calendario de
// examenes (HU-40) pasa a "Exámenes > Calendario de exámenes".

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
    texto: 'Estudiantes registrados',
    cargar: async () => (await api.get('/estudiantes', { params: { per_page: 1 } })).data.total ?? 0,
  },
  {
    permiso: 'examenes.ver',
    texto: 'Exámenes programados',
    cargar: async () => (await api.get('/examenes', { params: { per_page: 1, estado: 'programado' } })).data.total ?? 0,
  },
  {
    permiso: 'ambientes.ver',
    texto: 'Ambientes disponibles',
    cargar: async () => (await api.get('/ambientes')).data.length,
  },
  {
    permiso: 'usuarios.ver',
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

function Dato({ dato, className = '' }) {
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
    <div className={`border-gray-100 px-2 py-7 text-center sm:px-6 ${className}`}>
      <p className="texto-kairos text-4xl sm:text-5xl font-bold leading-none tabular-nums">{valor ?? '…'}</p>
      <p className="mt-2 text-sm text-gray-500">{dato.texto}</p>
    </div>
  );
}

function Etiqueta({ children }) {
  return <p className="text-xs font-semibold uppercase tracking-[0.16em] text-kairos-600">{children}</p>;
}

export default function Home() {
  const { usuario, tiene } = useAuth();
  const nombre = usuario?.nombre_completo?.split(' ')[0] ?? '';
  const hoy = capitalizar(
    new Date().toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/La_Paz' })
  );
  const datos = DATOS.filter((d) => tiene(d.permiso));
  const columnas = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-2 lg:grid-cols-4' }[datos.length];

  return (
    <div className="mx-auto max-w-6xl">
      {/* Bienvenida */}
      <section className="relative grid items-center gap-10 pt-4 pb-14 sm:pt-8 lg:grid-cols-[1.3fr_1fr] lg:pb-20">
        <div>
          <Etiqueta>Sistema de Control de Ingreso a Exámenes Masivos</Etiqueta>
          <h1 className="mt-4 text-4xl sm:text-5xl lg:text-[3.4rem] font-bold leading-[1.08] tracking-tight text-gray-800">
            Bienvenido a <span className="texto-kairos">Kairos Digital Systems</span>
          </h1>
          <p className="mt-6 max-w-xl text-base sm:text-lg leading-relaxed text-gray-500">
            Hola{nombre ? `, ${nombre}` : ''}. Este sistema automatiza el registro, la verificación de identidad y el control de acceso
            de los estudiantes a los exámenes masivos, en tiempo real y desde cualquier dispositivo.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-gray-500">
            <span className="inline-flex items-center gap-2">
              <span className="text-kairos-600"><CalendarIcon size={16} /></span>
              {hoy}
            </span>
            {usuario?.rol?.nombre && (
              <span className="inline-flex items-center gap-2">
                <span className="text-kairos-600"><ShieldIcon size={16} /></span>
                {capitalizar(usuario.rol.nombre)}
              </span>
            )}
          </div>
        </div>

        <div className="relative flex justify-center lg:justify-end">
          <div className="inicio-brillo pointer-events-none absolute left-1/2 top-1/2 h-[26rem] w-[26rem] -translate-x-1/2 -translate-y-1/2 rounded-full" aria-hidden="true" />
          <img src={logo} alt="Kairos Digital Systems" className="inicio-logo relative w-full max-w-[260px] sm:max-w-[360px] select-none" draggable="false" />
        </div>
      </section>

      {/* El sistema hoy */}
      {datos.length > 0 && (
        <section aria-label="El sistema hoy" className={`grid ${columnas} border-y border-gray-100`}>
          {datos.map((d, i) => (
            <Dato
              key={d.texto}
              dato={d}
              className={
                datos.length === 4
                  ? `${i % 2 ? 'border-l' : ''} ${i >= 2 ? 'border-t lg:border-t-0' : ''} ${i === 2 ? 'lg:border-l' : ''}`
                  : i > 0
                    ? 'border-l'
                    : ''
              }
            />
          ))}
        </section>
      )}

      {/* Recorrido del proyecto */}
      <section className="py-16 lg:py-20">
        <div className="max-w-2xl">
          <Etiqueta>Nuestro recorrido</Etiqueta>
          <h2 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-gray-800">De la planificación a la entrega final</h2>
          <p className="mt-3 text-gray-500">
            Seis sprints con Scrum, del 31 de agosto al 7 de diciembre de 2026, con una entrega revisada al final de cada uno.
          </p>
        </div>
        <ol className="relative mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-6 lg:gap-6">
          <span className="absolute left-0 right-0 top-[11px] hidden h-px bg-gradient-to-r from-kairos-200 via-kairos-400 to-kairos-200 lg:block" aria-hidden="true" />
          {HITOS.map((h) => (
            <li key={h.sprint} className="relative">
              <span className="relative z-10 flex h-6 w-6 items-center justify-center rounded-full bg-white ring-4 ring-kairos-100">
                <span className="h-2.5 w-2.5 rounded-full bg-kairos-500" />
              </span>
              <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-kairos-600">{h.sprint}</p>
              <p className="mt-1 text-sm font-semibold leading-snug text-gray-800">{h.titulo}</p>
              <p className="mt-1 text-xs text-gray-400 tabular-nums">{h.fecha}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Quienes somos */}
      <section className="grid gap-10 border-t border-gray-100 py-16 lg:grid-cols-[1fr_1.2fr] lg:py-20">
        <div>
          <Etiqueta>Quiénes somos</Etiqueta>
          <h2 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-gray-800">Kairos Digital Systems S.R.L.</h2>
          <p className="mt-4 leading-relaxed text-gray-500">
            Somos una empresa especializada en el desarrollo de productos de software. Nos diferenciamos por aplicar un proceso de
            diseño e implementación riguroso, con soluciones de alto valor técnico y funcional orientadas a resolver problemas reales
            de gestión institucional.
          </p>
        </div>
        <div className="grid gap-8 sm:grid-cols-2">
          <div className="border-l-2 border-kairos-400 pl-5">
            <p className="text-sm font-semibold text-gray-800">Misión</p>
            <p className="mt-2 text-sm leading-relaxed text-gray-500">
              Brindar soluciones tecnológicas innovadoras y de calidad, acompañando a nuestros clientes en la digitalización y
              optimización de sus procesos, con mejora continua y metodologías ágiles.
            </p>
          </div>
          <div className="border-l-2 border-kairos-400 pl-5">
            <p className="text-sm font-semibold text-gray-800">Visión</p>
            <p className="mt-2 text-sm leading-relaxed text-gray-500">
              Ser una empresa de referencia en el desarrollo de software a nivel local, reconocida por la calidad, puntualidad y
              compromiso de sus soluciones.
            </p>
          </div>
        </div>
      </section>

      {/* Equipo */}
      <section className="border-t border-gray-100 py-16 lg:py-20">
        <div className="text-center">
          <Etiqueta>Nuestro equipo</Etiqueta>
          <h2 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-gray-800">Cinco personas, un producto</h2>
        </div>
        <ul className="mt-12 grid grid-cols-2 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
          {EQUIPO.map((p) => (
            <li key={p.nombre} className="flex flex-col items-center px-2 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-kairos-gradient text-lg font-semibold text-white shadow-glow">
                {iniciales(p.nombre)}
              </span>
              <p className="mt-4 text-sm font-semibold leading-snug text-gray-800">{p.nombre}</p>
              <p className="mt-1 text-xs text-kairos-600">{p.rol}</p>
            </li>
          ))}
        </ul>
      </section>

      <footer className="flex flex-col items-center gap-1 border-t border-gray-100 py-8 text-center text-xs text-gray-400 sm:flex-row sm:justify-between sm:text-left">
        <p>© 2026 Kairos Digital Systems S.R.L. · Cochabamba, Bolivia</p>
        <p>Desarrollado con Laravel, React y PostgreSQL</p>
      </footer>
    </div>
  );
}
