// Presentacion final: modo oscuro. El tema elegido se recuerda en este navegador; si nunca
// se eligio, se usa el del sistema operativo. Los colores estan en index.css (html.dark).
const CLAVE = 'kairos_tema';

export function temaGuardado() {
  try {
    const t = localStorage.getItem(CLAVE);
    if (t === 'oscuro' || t === 'claro') return t;
  } catch {
    // Sin almacenamiento: se usa el tema del sistema.
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro';
}

export function aplicarTema(tema) {
  document.documentElement.classList.toggle('dark', tema === 'oscuro');
}

export function guardarTema(tema) {
  try {
    localStorage.setItem(CLAVE, tema);
  } catch {
    // Si no se puede guardar, el tema igual se aplica en esta sesion.
  }
  aplicarTema(tema);
}
