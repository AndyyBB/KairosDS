import icono from '../assets/kairos-icono.png';
import logo from '../assets/kairos-logo.png';

// Presentacion final: marco de "Iniciar sesión" y "Recuperar contraseña" con el mismo estilo de la
// pantalla de Inicio: fondo blanco con brillos turquesa, el logo de Kairos de fondo (marca de agua)
// y, en computadora, la presentacion del sistema a la izquierda del formulario.
export default function MarcoAcceso({ children }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-white">
      <div className="inicio-brillo pointer-events-none absolute -left-48 -top-48 h-[38rem] w-[38rem] rounded-full" aria-hidden="true" />
      <div className="inicio-brillo pointer-events-none absolute -bottom-56 -right-40 h-[44rem] w-[44rem] rounded-full" aria-hidden="true" />

      <div className="relative mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-4 py-10 sm:px-8 lg:grid-cols-[1.15fr_1fr]">
        <div className="relative hidden lg:block">
          {/* Logo de Kairos de fondo (marca de agua) detras de la presentacion. */}
          <img
            src={icono}
            alt=""
            aria-hidden="true"
            draggable="false"
            className="pointer-events-none absolute -left-24 top-1/2 w-[46rem] max-w-none -translate-y-1/2 select-none opacity-[0.09]"
          />
          <img src={logo} alt="Kairos Digital Systems" className="logo-kairos relative w-72 select-none" draggable="false" />
          <p className="relative mt-10 text-xs font-semibold uppercase tracking-[0.16em] text-kairos-600">Sistema de Control de Ingreso a Exámenes Masivos</p>
          <h2 className="relative mt-4 text-4xl xl:text-5xl font-bold leading-[1.1] tracking-tight text-gray-800">
            Control de ingreso <span className="texto-kairos">seguro y en tiempo real</span>
          </h2>
          <p className="relative mt-5 max-w-lg text-lg leading-relaxed text-gray-500">
            Registro, verificación de identidad y control de acceso de los estudiantes a los exámenes masivos, desde cualquier
            dispositivo.
          </p>
        </div>

        <div className="flex justify-center lg:justify-end">
          <div className="w-full max-w-md rounded-3xl border border-gray-100 bg-white p-8 shadow-xl sm:p-10">{children}</div>
        </div>
      </div>
    </div>
  );
}
