import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../api/AuthContext';
import logo from '../assets/kairos-logo.png';
import icono from '../assets/kairos-icono.png';
import { AlertaIcon, ClipboardCheckIcon, IdCardIcon, ReporteIcon, ShieldIcon, StudentIcon } from '../components/Iconos';
import { modulosPermitidos } from '../components/navegacion';

// Presentacion final (observacion de la ingeniera): la pantalla de Inicio es una pagina de
// bienvenida de Kairos Digital Systems S.R.L. a pantalla completa, SIN el menu lateral. Es lo
// primero que se ve al iniciar sesion; con "Ingresar al sistema" se entra a la primera pantalla
// permitida (con el menu lateral). El calendario de examenes (HU-40) esta en
// "Exámenes > Calendario de exámenes".

// Lo que hace el sistema (requerimientos de la propuesta tecnica).
const FUNCIONES = [
  { icon: StudentIcon, titulo: 'Gestión académica', texto: 'Estudiantes, ambientes y exámenes, con inscripción, habilitación e importación de listas desde Excel.' },
  { icon: IdCardIcon, titulo: 'Verificación de identidad', texto: 'Por código universitario, documento de identidad o código QR, con validación automática de la habilitación.' },
  { icon: ClipboardCheckIcon, titulo: 'Control de ingreso en tiempo real', texto: 'Ingreso único por examen, verificación del ambiente y registro automático de la fecha y hora.' },
  { icon: AlertaIcon, titulo: 'Central de riesgos', texto: 'Intentos de ingreso indebido con nivel de riesgo y reincidencia, expulsiones y situaciones excepcionales.' },
  { icon: ReporteIcon, titulo: 'Reportes', texto: 'Asistencia, ausentismo, central de riesgos y estudiantes registrados, exportables a PDF y Excel.' },
  { icon: ShieldIcon, titulo: 'Seguridad y trazabilidad', texto: 'Roles y permisos, historial de operaciones, respaldos y dominios de correo permitidos.' },
];

const EQUIPO = [
  { nombre: 'Andy Ortuño Orozco', rol: 'Product Owner' },
  { nombre: 'Maicol Acuña Salazar', rol: 'Scrum Master' },
  { nombre: 'Maria Jose Torrico Arévalo', rol: 'Scrum Team' },
  { nombre: 'David Vasquez Ortuño', rol: 'Scrum Team' },
  { nombre: 'Beyda Skarlet Pizzo Galindo', rol: 'Scrum Team' },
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

const iniciales = (nombre = '') =>
  nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

function Flecha() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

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

function Etiqueta({ children, centro = false }) {
  return <p className={`text-xs font-semibold uppercase tracking-[0.16em] text-kairos-600 ${centro ? 'text-center' : ''}`}>{children}</p>;
}

export default function Home() {
  const { usuario, tiene, esAdministrador, esPrincipal, rol } = useAuth();
  const nombre = usuario?.nombre_completo?.split(' ')[0] ?? '';
  const datos = DATOS.filter((d) => tiene(d.permiso));

  // "Ingresar al sistema": primera pantalla permitida del usuario (ya con el menu lateral).
  const primero = modulosPermitidos(tiene, esAdministrador, rol, esPrincipal).find((m) => m.to !== '/');
  const entrada = primero ? (primero.items ? primero.items[0].to : primero.to) : '/cambiar-contrasena';

  const BotonIngresar = ({ grande = false }) => (
    <Link
      to={entrada}
      className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-kairos-gradient font-semibold text-white shadow-glow transition hover:shadow-glow-lg hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-kairos-400 focus:ring-offset-2 ${
        grande ? 'px-6 py-3 text-base' : 'px-4 py-2 text-sm'
      }`}
    >
      {grande ? (
        'Ingresar al sistema'
      ) : (
        <>
          <span className="sm:hidden">Ingresar</span>
          <span className="hidden sm:inline">Ingresar al sistema</span>
        </>
      )}
      <Flecha />
    </Link>
  );

  return (
    <div className="min-h-screen bg-white">
      {/* Barra superior */}
      <header className="sticky top-0 z-30 border-b border-gray-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-kairos-50 p-1">
              <img src={icono} alt="" className="h-full w-full object-contain" draggable="false" />
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[15px] font-bold tracking-tight text-gray-800">Kairos</p>
              <p className="truncate text-[11px] font-semibold uppercase tracking-[0.16em] text-kairos-600">Digital Systems</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden items-center gap-2.5 sm:flex">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-kairos-gradient text-xs font-semibold text-white">
                {iniciales(usuario?.nombre_completo) || 'K'}
              </span>
              <span className="max-w-[12rem] truncate text-sm font-medium text-gray-700">{usuario?.nombre_completo}</span>
            </div>
            <BotonIngresar />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Bienvenida */}
        <section className="grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <Etiqueta>Sistema de Control de Ingreso a Exámenes Masivos</Etiqueta>
            <h1 className="mt-4 text-4xl sm:text-5xl lg:text-[3.4rem] font-bold leading-[1.08] tracking-tight text-gray-800">
              Bienvenido a <span className="texto-kairos">Kairos Digital Systems</span>
            </h1>
            <p className="mt-6 max-w-xl text-base sm:text-lg leading-relaxed text-gray-500">
              Hola{nombre ? `, ${nombre}` : ''}. Este sistema automatiza el registro, la verificación de identidad y el control de
              acceso de los estudiantes a los exámenes masivos, en tiempo real y desde cualquier dispositivo.
            </p>
            <div className="mt-8">
              <BotonIngresar grande />
            </div>
          </div>

          <div className="relative flex justify-center lg:justify-end">
            <div className="inicio-brillo pointer-events-none absolute left-1/2 top-1/2 h-[26rem] w-[26rem] -translate-x-1/2 -translate-y-1/2 rounded-full" aria-hidden="true" />
            <img src={logo} alt="Kairos Digital Systems" className="inicio-logo relative w-full max-w-[260px] sm:max-w-[360px] select-none" draggable="false" />
          </div>
        </section>

        {/* El sistema hoy */}
        {datos.length > 0 && (
          <section
            aria-label="El sistema hoy"
            className={`grid border-y border-gray-100 ${{ 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-2 lg:grid-cols-4' }[datos.length]}`}
          >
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

        {/* Lo que hace el sistema */}
        <section className="py-16 lg:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <Etiqueta centro>El sistema</Etiqueta>
            <h2 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-gray-800">Todo el control de un examen masivo, en un solo lugar</h2>
            <p className="mt-3 text-gray-500">Del registro de los estudiantes al reporte final, cada paso queda verificado y registrado.</p>
          </div>
          <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {FUNCIONES.map((f) => (
              <div key={f.titulo} className="flex gap-4">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-kairos-50 text-kairos-700">
                  <f.icon size={19} />
                </span>
                <div>
                  <h3 className="font-semibold text-gray-800">{f.titulo}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-gray-500">{f.texto}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Quienes somos */}
        <section className="grid gap-10 border-t border-gray-100 py-16 lg:grid-cols-[1fr_1.2fr] lg:py-24">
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
                Impulsamos la transformación digital de las organizaciones mediante el desarrollo e implementación de soluciones de
                software estratégicas, confiables y de alto valor, orientadas a automatizar procesos, optimizar recursos y mejorar la
                eficiencia operativa.
              </p>
            </div>
            <div className="border-l-2 border-kairos-400 pl-5">
              <p className="text-sm font-semibold text-gray-800">Visión</p>
              <p className="mt-2 text-sm leading-relaxed text-gray-500">
                Ser una empresa de referencia en el desarrollo de software, reconocida por la calidad, puntualidad y compromiso de sus
                soluciones, generando valor sostenible para las organizaciones con las que trabajamos.
              </p>
            </div>
          </div>
        </section>

        {/* Equipo */}
        <section className="border-t border-gray-100 py-16 lg:py-24">
          <Etiqueta centro>Nuestro equipo</Etiqueta>
          <h2 className="mt-3 text-center text-2xl sm:text-3xl font-bold tracking-tight text-gray-800">Cinco personas, un producto</h2>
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

        {/* Llamado final */}
        <section className="mb-16 overflow-hidden rounded-3xl bg-kairos-gradient px-6 py-12 text-center text-white sm:px-12">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">Todo listo para el próximo examen</h2>
          <p className="mx-auto mt-3 max-w-xl text-white/80">Ingresa al sistema para gestionar estudiantes, exámenes y el control de ingreso.</p>
          <Link
            to={entrada}
            className="mt-8 inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-semibold text-kairos-800 shadow-lg transition hover:bg-kairos-50"
          >
            Ingresar al sistema
            <Flecha />
          </Link>
        </section>
      </main>

      <footer className="border-t border-gray-100">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-1 px-4 py-8 text-center text-xs text-gray-400 sm:flex-row sm:justify-between sm:px-6 sm:text-left lg:px-8">
          <p>© 2026 Kairos Digital Systems S.R.L. · Cochabamba, Bolivia</p>
          <p>Desarrollado con Laravel, React y PostgreSQL</p>
        </div>
      </footer>
    </div>
  );
}
