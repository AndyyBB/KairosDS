import { Fragment, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../api/AuthContext';
import icono from '../assets/kairos-icono.png';
import { LockIcon, LogoutIcon } from './Iconos';
import { modulosPermitidos, rutaDeItem } from './navegacion';
import { useTablasMoviles } from './TablasMoviles';
import { guardarTema, temaGuardado } from '../utils/tema';

// Presentacion final: menu lateral renovado. Los modulos se agrupan por seccion (Gestion
// academica, Control y seguimiento, Administracion), el menu se desplaza solo en su parte
// central (con una barra de desplazamiento fina), con el menu oculto cada icono muestra su
// nombre al pasar el mouse, y abajo queda la tarjeta del usuario con sus acciones.

function IconoTema({ oscuro }) {
  return oscuro ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  );
}

function Chevron({ abierto }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      className={`ml-auto shrink-0 opacity-60 transition-transform duration-200 ${abierto ? 'rotate-90' : ''}`}
      aria-hidden="true"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

// Presentacion final: boton de mostrar / ocultar el menu con el icono tipico de tres lineas.
function IconoMenu() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

const enModulo = (pathname, base) => pathname === base || pathname.startsWith(`${base}/`);

const iniciales = (nombre = '') =>
  nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || 'K';

const capitalizar = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '');

// Boton para ocultar / mostrar el menu lateral (en computadora queda solo la columna de
// iconos). La preferencia se recuerda en el navegador.
const CLAVE_MENU = 'kairos_menu_oculto';
function leerPreferencia() {
  try {
    return localStorage.getItem(CLAVE_MENU) === '1';
  } catch {
    return false;
  }
}

export default function Layout() {
  const { usuario, logout, tiene, esAdministrador, esPrincipal, rol } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Hito 5: en celulares las tablas se muestran como tarjetas.
  const principal = useRef(null);
  useTablasMoviles(principal);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [tema, setTema] = useState(temaGuardado);
  // Nombre que se muestra al pasar el mouse por un icono con el menu oculto.
  const [ayuda, setAyuda] = useState(null);

  const modulos = modulosPermitidos(tiene, esAdministrador, rol, esPrincipal);
  const moduloActual = modulos.find((m) => m.base && enModulo(pathname, m.base));
  // Solo un modulo desplegado a la vez: el de la pantalla actual (en Inicio, ninguno).
  const [abierto, setAbierto] = useState(moduloActual?.base ?? null);
  const [oculto, setOculto] = useState(leerPreferencia);
  // Bloque de cada modulo desplegable, para mostrar sus opciones al desplegarlo.
  const grupos = useRef({});
  // En celular el menu siempre se muestra completo (panel deslizable).
  const compacto = oculto && !menuAbierto;

  function alternarMenu() {
    setAyuda(null);
    setOculto((v) => {
      try {
        localStorage.setItem(CLAVE_MENU, v ? '0' : '1');
      } catch {
        // sin almacenamiento: solo se cambia en esta sesion
      }
      return !v;
    });
  }

  function cambiarTema() {
    const nuevo = tema === 'oscuro' ? 'claro' : 'oscuro';
    guardarTema(nuevo);
    setTema(nuevo);
  }

  // En pantallas chicas el menu es un panel deslizable: se cierra al navegar o con Escape.
  // Al navegar, queda desplegado solo el modulo de la pantalla actual.
  useEffect(() => {
    setMenuAbierto(false);
    setAyuda(null);
    setAbierto(moduloActual?.base ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (!menuAbierto) return undefined;
    const alTeclear = (e) => e.key === 'Escape' && setMenuAbierto(false);
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [menuAbierto]);

  // Clic en un modulo: solo despliega o pliega sus opciones (no cambia de pantalla). Con el
  // menu oculto (solo iconos), el clic vuelve a mostrar el menu con ese modulo desplegado.
  function clicModulo(modulo) {
    if (compacto) {
      alternarMenu();
      setAbierto(modulo.base);
      mostrarOpciones(modulo.base);
      return;
    }
    if (abierto !== modulo.base) mostrarOpciones(modulo.base);
    setAbierto((a) => (a === modulo.base ? null : modulo.base));
  }

  // Al desplegar un modulo que queda al final del menu (por ejemplo "Usuarios"), sus opciones
  // se abren fuera de la parte visible: el menu se desplaza solo hasta mostrarlas. Se espera a
  // que termine la animacion del submenu (200 ms).
  function mostrarOpciones(base) {
    setTimeout(() => {
      grupos.current[base]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 230);
  }

  // Con el menu oculto, cada icono muestra su nombre a la derecha al pasar el mouse o al
  // recibir el foco con el teclado.
  const conAyuda = (texto) =>
    compacto
      ? {
          onMouseEnter: (e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setAyuda({ texto, top: r.top + r.height / 2, left: r.right + 12 });
          },
          onMouseLeave: () => setAyuda(null),
          onFocus: (e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setAyuda({ texto, top: r.top + r.height / 2, left: r.right + 12 });
          },
          onBlur: () => setAyuda(null),
          'aria-label': texto,
        }
      : {};

  // Presentacion final: en Inicio el fondo es blanco y el menu lateral se funde con la pagina.
  const esInicio = pathname === '/';

  const pantallaActual =
    moduloActual?.items.find((i) => rutaDeItem(pathname, i))?.label ??
    modulos.find((m) => m.to && (m.exacto ? pathname === m.to : enModulo(pathname, m.to)))?.label ??
    'Kairos';

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  // Fila del menu (enlace directo o modulo). "fuerte": pantalla actual (degradado Kairos);
  // "suave": modulo que contiene la pantalla actual.
  const claseFila = (estado) =>
    `group flex w-full items-center gap-3 rounded-xl text-sm font-medium transition-colors ${compacto ? 'h-11 justify-center' : 'h-10 px-2'} ${
      estado === 'fuerte'
        ? 'bg-kairos-gradient text-white shadow-glow'
        : estado === 'suave'
          ? 'bg-kairos-50 text-kairos-800'
          : 'text-gray-600 hover:bg-gray-50 hover:text-kairos-700'
    }`;

  const claseIcono = (estado) =>
    `flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
      estado === 'fuerte' ? 'text-white' : estado === 'suave' ? 'text-kairos-700' : 'text-gray-500 group-hover:text-kairos-700'
    }`;

  let seccionAnterior = null;

  return (
    <div className="min-h-screen lg:flex">
      {/* Barra superior (solo en pantallas chicas) */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center gap-3 bg-white/90 backdrop-blur border-b border-kairos-100 px-4 py-3 shadow-md">
        <button
          type="button"
          onClick={() => setMenuAbierto(true)}
          aria-label="Abrir menú"
          aria-expanded={menuAbierto}
          className="rounded-lg border border-gray-300 p-2 text-gray-700 hover:bg-gray-50"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <img src={icono} alt="" className="h-8 w-auto" />
        <div className="min-w-0">
          <p className="font-semibold text-gray-800 leading-tight">Kairos</p>
          <p className="text-xs text-gray-400 leading-tight break-words">{pantallaActual}</p>
        </div>
      </header>

      {menuAbierto && (
        <div className="lg:hidden fixed inset-0 z-40 bg-kairos-950/40 backdrop-blur-sm" onClick={() => setMenuAbierto(false)} aria-hidden="true" />
      )}

      <aside
        className={`menu-lateral fixed inset-y-0 left-0 z-50 flex h-screen max-w-[85vw] flex-col overflow-hidden border-r ${esInicio ? 'border-transparent' : 'border-gray-100'} bg-white shadow-xl transition-[width,transform] duration-200 lg:sticky lg:top-0 lg:z-auto lg:translate-x-0 lg:shrink-0 lg:shadow-none ${
          compacto ? 'w-[17rem] lg:w-[5rem]' : 'w-[17rem]'
        } ${menuAbierto ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Marca */}
        <div className={`flex shrink-0 items-center border-b border-gray-100 ${compacto ? 'flex-col gap-3 px-2 py-4' : 'gap-3 px-4 h-[4.5rem]'}`}>
          {/* Presentacion final: el icono va solo, sin recuadro */}
          <img src={icono} alt="Kairos Digital Systems" className={`shrink-0 object-contain ${compacto ? 'h-9 w-12' : 'h-10 w-14'}`} draggable="false" />
          {!compacto && (
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[15px] font-bold tracking-tight text-gray-800">Kairos</p>
              <p className="truncate text-[11px] font-semibold uppercase tracking-[0.16em] text-kairos-600">Digital Systems</p>
            </div>
          )}
          <button
            type="button"
            onClick={alternarMenu}
            {...conAyuda('Mostrar menú')}
            title={compacto ? undefined : 'Ocultar menú'}
            aria-label={oculto ? 'Mostrar menú' : 'Ocultar menú'}
            className="hidden lg:inline-flex shrink-0 items-center justify-center rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-50 hover:text-kairos-700"
          >
            <IconoMenu />
          </button>
          <button
            type="button"
            onClick={() => setMenuAbierto(false)}
            aria-label="Cerrar menú"
            className="lg:hidden shrink-0 rounded-lg p-1.5 text-gray-400 hover:bg-gray-50 hover:text-kairos-700"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Opciones (solo esta parte se desplaza) */}
        <nav className={`menu-scroll flex-1 overflow-y-auto overflow-x-hidden pb-4 ${compacto ? 'px-3 pt-3' : 'px-3 pt-2'}`} aria-label="Menú principal">
          {modulos.map((m) => {
            const nuevaSeccion = m.seccion && m.seccion !== seccionAnterior;
            seccionAnterior = m.seccion ?? seccionAnterior;
            const encabezado = nuevaSeccion ? (
              compacto ? (
                <div className="mx-2 my-3 border-t border-gray-100" aria-hidden="true" />
              ) : (
                <p className="px-2 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400">{m.seccion}</p>
              )
            ) : null;

            // Enlace directo (Inicio, Roles y permisos, historiales) o modulo de una sola
            // pantalla (Control de ingreso).
            const directo = !m.items || (m.directo && m.items.length === 1);
            if (directo) {
              const destino = m.items ? m.items[0].to : m.to;
              const activo = m.items ? enModulo(pathname, m.base) : m.exacto ? pathname === m.to : enModulo(pathname, m.to);
              const estado = activo ? 'fuerte' : null;
              return (
                <Fragment key={m.base ?? m.to}>
                  {encabezado}
                  <NavLink to={destino} className={`${claseFila(estado)} ${!m.seccion ? 'mt-1' : 'mt-0.5'}`} {...conAyuda(m.label)}>
                    <span className={claseIcono(estado)}>
                      <m.icon size={18} />
                    </span>
                    {!compacto && <span className="min-w-0 break-words leading-snug">{m.label}</span>}
                  </NavLink>
                </Fragment>
              );
            }

            const activo = moduloActual?.base === m.base;
            const desplegado = abierto === m.base && !compacto;
            const estado = activo ? 'suave' : null;
            return (
              <Fragment key={m.base}>
                {encabezado}
                <div
                  className="mt-0.5"
                  ref={(el) => {
                    grupos.current[m.base] = el;
                  }}
                >
                  <button type="button" onClick={() => clicModulo(m)} aria-expanded={desplegado} className={claseFila(estado)} {...conAyuda(m.label)}>
                    <span className={claseIcono(estado)}>
                      <m.icon size={18} />
                    </span>
                    {!compacto && <span className="min-w-0 break-words leading-snug">{m.label}</span>}
                    {!compacto && <Chevron abierto={desplegado} />}
                  </button>

                  {/* Submenu con animacion de altura */}
                  <div className={`grid transition-[grid-template-rows] duration-200 ease-out ${desplegado ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                    <div className="overflow-hidden">
                      <ul className="my-1 ml-[1.45rem] space-y-0.5 border-l border-gray-200 pl-3">
                        {m.items.map((item) => {
                          const itemActivo = rutaDeItem(pathname, item);
                          return (
                            <li key={item.to} className="relative">
                              {itemActivo && <span className="absolute -left-[13px] top-1.5 bottom-1.5 w-[3px] rounded-full bg-kairos-500" aria-hidden="true" />}
                              <NavLink
                                to={item.to}
                                tabIndex={desplegado ? 0 : -1}
                                className={`block break-words leading-snug rounded-lg px-3 py-1.5 text-[13px] transition-colors ${
                                  itemActivo ? 'bg-kairos-50 font-semibold text-kairos-800' : 'text-gray-500 hover:bg-gray-50 hover:text-kairos-700'
                                }`}
                              >
                                {item.label}
                              </NavLink>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                </div>
              </Fragment>
            );
          })}
        </nav>

        {/* Usuario y acciones */}
        <div className={`menu-pie shrink-0 border-t border-gray-100 ${compacto ? 'px-3 py-3' : 'p-3'}`}>
          {compacto ? (
            <div className="flex flex-col items-center gap-1.5">
              <span
                tabIndex={0}
                {...conAyuda(`${usuario?.nombre_completo ?? ''} (${capitalizar(usuario?.rol?.nombre)})`)}
                className="mb-1 flex h-9 w-9 items-center justify-center rounded-full bg-kairos-gradient text-xs font-semibold text-white"
              >
                {iniciales(usuario?.nombre_completo)}
              </span>
              <button type="button" onClick={cambiarTema} aria-pressed={tema === 'oscuro'} {...conAyuda(tema === 'oscuro' ? 'Modo claro' : 'Modo oscuro')} className="flex h-10 w-10 items-center justify-center rounded-xl text-gray-500 hover:bg-gray-50 hover:text-kairos-700">
                <IconoTema oscuro={tema === 'oscuro'} />
              </button>
              <NavLink
                to="/cambiar-contrasena"
                {...conAyuda('Cambiar contraseña')}
                className={({ isActive }) =>
                  `flex h-10 w-10 items-center justify-center rounded-xl ${isActive ? 'bg-kairos-gradient text-white shadow-glow' : 'text-gray-500 hover:bg-gray-50 hover:text-kairos-700'}`
                }
              >
                <LockIcon size={18} />
              </NavLink>
              <button type="button" onClick={handleLogout} {...conAyuda('Cerrar sesión')} className="flex h-10 w-10 items-center justify-center rounded-xl text-gray-500 hover:bg-red-50 hover:text-red-600">
                <LogoutIcon size={18} />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-kairos-gradient text-xs font-semibold text-white">
                  {iniciales(usuario?.nombre_completo)}
                </span>
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold leading-snug text-gray-800">{usuario?.nombre_completo}</p>
                  <p className="break-words text-xs text-gray-500">{capitalizar(usuario?.rol?.nombre)}</p>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1">
                {/* Presentacion final: modo oscuro */}
                <button
                  type="button"
                  onClick={cambiarTema}
                  aria-pressed={tema === 'oscuro'}
                  className="flex flex-col items-center gap-1 rounded-lg py-2 text-[11px] font-medium text-gray-500 transition-colors hover:bg-gray-50 hover:text-kairos-700"
                >
                  <IconoTema oscuro={tema === 'oscuro'} />
                  {tema === 'oscuro' ? 'Modo claro' : 'Modo oscuro'}
                </button>
                {/* HU-38: cada usuario cambia su propia contraseña */}
                <NavLink
                  to="/cambiar-contrasena"
                  className={({ isActive }) =>
                    `flex flex-col items-center gap-1 rounded-lg py-2 text-[11px] font-medium transition-colors ${
                      isActive ? 'bg-kairos-50 text-kairos-800' : 'text-gray-500 hover:bg-gray-50 hover:text-kairos-700'
                    }`
                  }
                >
                  <LockIcon size={18} />
                  Contraseña
                </NavLink>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex flex-col items-center gap-1 rounded-lg py-2 text-[11px] font-medium text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600"
                >
                  <LogoutIcon size={18} />
                  Cerrar sesión
                </button>
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Nombre del icono con el menu oculto */}
      {compacto && ayuda && (
        <div
          role="tooltip"
          className="menu-ayuda pointer-events-none fixed z-[60] -translate-y-1/2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium shadow-lg"
          style={{ top: ayuda.top, left: ayuda.left }}
        >
          {ayuda.texto}
        </div>
      )}

      <main ref={principal} className={`tablas-moviles flex-1 min-w-0 p-4 sm:p-6 lg:p-8 ${esInicio ? 'bg-white min-h-screen lg:px-12' : 'bg-transparent'}`}>
        <Outlet />
      </main>
    </div>
  );
}
