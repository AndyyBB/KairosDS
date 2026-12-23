import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../api/client';
import { primerError } from '../api/errores';

// Observacion de la licenciada: al registrar una incidencia tambien se registra una EVIDENCIA,
// distinta de la descripcion: una foto (por ejemplo del carnet o de la situacion) o un PDF.
// Las fotos se reducen en el navegador (lado mayor de 1280 px, JPG) antes de enviarse, asi
// pesan poco (unos 150 KB) aunque se tomen con la camara del celular. Los PDF, hasta 1 MB.
export const MAXIMO_EVIDENCIAS = 3;
const BYTES_PDF = 1024 * 1024;

function leerComoDataURL(archivo) {
  return new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => mal(new Error('No se pudo leer el archivo.'));
    r.readAsDataURL(archivo);
  });
}

async function reducirFoto(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => mal(new Error('No se pudo abrir la foto.'));
      i.src = url;
    });
    const lado = 1280;
    const escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(img.naturalWidth * escala));
    lienzo.height = Math.max(1, Math.round(img.naturalHeight * escala));
    const ctx = lienzo.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    return lienzo.toDataURL('image/jpeg', 0.75);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function nombreJpg(nombre) {
  return /\.(jpe?g)$/i.test(nombre) ? nombre : `${nombre.replace(/\.[^.]+$/, '') || 'foto'}.jpg`;
}

// Celular o tablet (en el iPad, Safari se presenta como Mac pero tiene pantalla tactil).
export function esMovil() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

const ICONOS = {
  camara: (
    <>
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </>
  ),
  galeria: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="M21 15l-5-5L5 21" />
    </>
  ),
  archivo: <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />,
};

function BotonEvidencia({ icono, children, ...props }) {
  return (
    <button
      type="button"
      className="inline-flex items-center gap-2 rounded-lg border border-dashed border-kairos-400 bg-white px-3.5 py-2 text-sm font-medium text-kairos-700 hover:bg-kairos-50 disabled:opacity-60"
      {...props}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICONOS[icono]}
      </svg>
      {children}
    </button>
  );
}

// En la computadora "Tomar foto" usa la camara web (en el celular se abre la camara del telefono).
function CamaraWeb({ onFoto, onCerrar }) {
  const video = useRef(null);
  const [error, setError] = useState('');
  const [lista, setLista] = useState(false);
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;

  useEffect(() => {
    let flujo = null;
    let vigente = true;
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((f) => {
        if (!vigente) {
          f.getTracks().forEach((t) => t.stop());
          return;
        }
        flujo = f;
        if (video.current) {
          video.current.srcObject = f;
          video.current.play().catch(() => {});
        }
      })
      .catch(() => setError('No se pudo usar la cámara. Revisa que el navegador tenga permiso para usarla.'));
    const tecla = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        cerrar.current();
      }
    };
    window.addEventListener('keydown', tecla, true);
    return () => {
      vigente = false;
      window.removeEventListener('keydown', tecla, true);
      flujo?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function capturar() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const escala = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(v.videoWidth * escala);
    lienzo.height = Math.round(v.videoHeight * escala);
    lienzo.getContext('2d').drawImage(v, 0, 0, lienzo.width, lienzo.height);
    onFoto(lienzo.toDataURL('image/jpeg', 0.8));
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div role="dialog" aria-modal="true" aria-label="Tomar foto" className="w-full max-w-xl rounded-2xl bg-white p-4 shadow-2xl">
        <p className="mb-2 text-sm font-semibold text-gray-800">Tomar foto</p>
        {error ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
        ) : (
          <video ref={video} playsInline muted onLoadedData={() => setLista(true)} className="aspect-video w-full rounded-lg bg-black object-contain" />
        )}
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onCerrar} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
            Cancelar
          </button>
          {!error && (
            <button type="button" disabled={!lista} onClick={capturar} className="bg-exito rounded-lg px-5 py-2 text-sm font-medium text-white disabled:opacity-60">
              Capturar foto
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const hora = () => new Date().toTimeString().slice(0, 8).replace(/:/g, '');

// Campo para adjuntar evidencias. "valor" es la lista [{nombre, datos, vista}] que se envia
// como "evidencias" (sin "vista"). Tres botones separados:
// - Tomar foto: abre la camara (celular) o la camara web (computadora, si tiene).
// - Subir foto: abre la galeria del telefono. Solo en celulares y tablets.
// - Adjuntar archivo: elige una foto o un PDF de los archivos.
export function CampoEvidencias({ valor, onCambiar, maximo = MAXIMO_EVIDENCIAS, id = 'evidencias' }) {
  const camara = useRef(null);
  const galeria = useRef(null);
  const archivo = useRef(null);
  const movil = useMemo(() => esMovil(), []);
  const [camaraWeb, setCamaraWeb] = useState(false);
  const [hayCamaraWeb, setHayCamaraWeb] = useState(false);
  const [error, setError] = useState('');
  const [leyendo, setLeyendo] = useState(false);

  // En la computadora "Tomar foto" aparece solo si hay una camara web.
  useEffect(() => {
    if (movil || !navigator.mediaDevices?.enumerateDevices || !navigator.mediaDevices.getUserMedia) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((d) => setHayCamaraWeb(d.some((x) => x.kind === 'videoinput')))
      .catch(() => {});
  }, [movil]);

  async function agregar(archivos) {
    if (!archivos.length) return;
    setError('');
    if (valor.length + archivos.length > maximo) {
      setError(`Puedes adjuntar hasta ${maximo} evidencias.`);
      return;
    }
    setLeyendo(true);
    const nuevas = [];
    try {
      for (const a of archivos) {
        if (a.type === 'application/pdf' || /\.pdf$/i.test(a.name)) {
          if (a.size > BYTES_PDF) throw new Error(`El PDF ${a.name} supera 1 MB. Mejor toma una foto del documento.`);
          nuevas.push({ nombre: a.name, datos: await leerComoDataURL(a), vista: null });
        } else if (a.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(a.name)) {
          const datos = await reducirFoto(a);
          nuevas.push({ nombre: nombreJpg(a.name), datos, vista: datos });
        } else {
          throw new Error(`${a.name} no es una foto ni un PDF.`);
        }
      }
      onCambiar([...valor, ...nuevas]);
    } catch (err) {
      setError(err.message || 'No se pudo leer el archivo.');
    } finally {
      setLeyendo(false);
    }
  }

  function elegir(e) {
    const archivos = [...(e.target.files ?? [])];
    e.target.value = '';
    agregar(archivos);
  }

  const restan = maximo - valor.length;
  const tomarFoto = () => (movil ? camara.current?.click() : setCamaraWeb(true));

  return (
    <div>
      <p className="block text-xs font-medium text-gray-700 mb-1">
        Evidencia <span className="font-normal text-gray-400">(opcional, foto o PDF, hasta {maximo})</span>
      </p>
      {/* Camara del telefono */}
      <input ref={camara} id={`${id}-camara`} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} onChange={elegir} aria-hidden="true" />
      {/* Galeria del telefono */}
      <input ref={galeria} id={`${id}-galeria`} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} onChange={elegir} aria-hidden="true" />
      {/* Archivos (fotos o PDF) */}
      <input
        ref={archivo}
        id={id}
        type="file"
        accept="application/pdf,.pdf,image/jpeg,image/png,image/webp"
        multiple
        className="sr-only"
        tabIndex={-1}
        onChange={elegir}
        aria-hidden="true"
      />
      {valor.length > 0 && (
        <ul className="mb-2 grid gap-2 sm:grid-cols-2">
          {valor.map((e, n) => (
            <li key={`${e.nombre}-${n}`} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white p-2">
              {e.vista ? (
                <img src={e.vista} alt="" className="h-11 w-11 shrink-0 rounded object-cover" />
              ) : (
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded bg-red-50 text-[11px] font-bold text-red-700">PDF</span>
              )}
              <span className="min-w-0 flex-1 break-all text-xs text-gray-700">{e.nombre}</span>
              <button
                type="button"
                onClick={() => onCambiar(valor.filter((_, i) => i !== n))}
                className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                aria-label={`Quitar ${e.nombre}`}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      {restan > 0 &&
        (leyendo ? (
          <p className="text-sm text-gray-500">Preparando...</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {(movil || hayCamaraWeb) && (
              <BotonEvidencia icono="camara" onClick={tomarFoto}>
                Tomar foto
              </BotonEvidencia>
            )}
            {movil && (
              <BotonEvidencia icono="galeria" onClick={() => galeria.current?.click()}>
                Subir foto
              </BotonEvidencia>
            )}
            <BotonEvidencia icono="archivo" onClick={() => archivo.current?.click()}>
              Adjuntar archivo
            </BotonEvidencia>
          </div>
        ))}
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
      {camaraWeb && (
        <CamaraWeb
          onCerrar={() => setCamaraWeb(false)}
          onFoto={(datos) => {
            setCamaraWeb(false);
            if (valor.length >= maximo) return;
            onCambiar([...valor, { nombre: `foto_${hora()}.jpg`, datos, vista: datos }]);
          }}
        />
      )}
    </div>
  );
}

// Lo que se envia al servidor.
export const paraEnviar = (lista) => lista.map(({ nombre, datos }) => ({ nombre, datos }));

// Abre la evidencia (el archivo se pide con la sesion del usuario).
async function abrir(evidencia, ventana) {
  const { data } = await api.get(`/incidencias/evidencias/${evidencia.id}`, { responseType: 'blob' });
  const url = URL.createObjectURL(data);
  if (ventana) ventana.location.href = url;
  else window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function Miniatura({ evidencia }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let vigente = true;
    let creado = null;
    if (evidencia.es_imagen) {
      api
        .get(`/incidencias/evidencias/${evidencia.id}`, { responseType: 'blob' })
        .then(({ data }) => {
          if (!vigente) return;
          creado = URL.createObjectURL(data);
          setUrl(creado);
        })
        .catch(() => {});
    }
    return () => {
      vigente = false;
      if (creado) URL.revokeObjectURL(creado);
    };
  }, [evidencia.id, evidencia.es_imagen]);
  if (!evidencia.es_imagen) {
    return <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-red-50 text-[11px] font-bold text-red-700">PDF</span>;
  }
  return url ? <img src={url} alt="" className="h-12 w-12 shrink-0 rounded object-cover" /> : <span className="h-12 w-12 shrink-0 rounded bg-gray-100" />;
}

// Evidencias ya registradas de una incidencia; con "incidenciaId" y "puedeAgregar" se pueden
// agregar mas (por ejemplo a un ingreso tardio, que el sistema registra solo).
export function ListaEvidencias({ evidencias = [], incidenciaId, puedeAgregar, onCambio }) {
  const [nuevas, setNuevas] = useState([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [agregando, setAgregando] = useState(false);

  async function ver(e) {
    setError('');
    // En el iPhone la ventana se abre antes de pedir el archivo (si no, la bloquea).
    const ventana = window.open('', '_blank');
    try {
      await abrir(e, ventana);
    } catch (err) {
      ventana?.close();
      setError(primerError(err, 'No se pudo abrir la evidencia.'));
    }
  }

  async function guardar() {
    if (!nuevas.length) return;
    setGuardando(true);
    setError('');
    try {
      const { data } = await api.post(`/incidencias/${incidenciaId}/evidencias`, { evidencias: paraEnviar(nuevas) });
      setNuevas([]);
      setAgregando(false);
      onCambio?.(data.evidencias, data.message);
    } catch (err) {
      setError(primerError(err, 'No se pudo agregar la evidencia.'));
    } finally {
      setGuardando(false);
    }
  }

  const restan = MAXIMO_EVIDENCIAS - evidencias.length;

  return (
    <div className="mt-2">
      <p className="text-xs font-semibold text-gray-700">Evidencias</p>
      {evidencias.length ? (
        <ul className="mt-1 grid gap-2 sm:grid-cols-2">
          {evidencias.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => ver(e)}
                className="flex w-full items-center gap-2 rounded-lg border border-gray-200 bg-white p-2 text-left hover:border-kairos-300"
              >
                <Miniatura evidencia={e} />
                <span className="min-w-0 flex-1">
                  <span className="block break-all text-xs font-medium text-gray-800">{e.nombre}</span>
                  <span className="block text-[11px] text-kairos-700">Ver ({e.tamano})</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-0.5 text-xs text-gray-500">Sin evidencias.</p>
      )}
      {puedeAgregar && incidenciaId && restan > 0 && (
        agregando ? (
          <div className="mt-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <CampoEvidencias valor={nuevas} onCambiar={setNuevas} maximo={restan} id={`evidencias-${incidenciaId}`} />
            <div className="mt-2 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setAgregando(false);
                  setNuevas([]);
                }}
                className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700"
              >
                Cancelar
              </button>
              <button type="button" disabled={!nuevas.length || guardando} onClick={guardar} className="bg-exito rounded-lg px-5 py-2 text-sm font-medium text-white disabled:opacity-60">
                {guardando ? 'Guardando...' : 'Guardar evidencia'}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAgregando(true)} className="mt-2 text-xs font-semibold text-kairos-700 hover:underline">
            + Agregar evidencia
          </button>
        )
      )}
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  );
}
