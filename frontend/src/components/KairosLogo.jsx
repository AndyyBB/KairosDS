import icono from '../assets/kairos-icono.png';

// Presentacion final: logo real de Kairos Digital Systems (icono), sobre una placa clara.
// "size" es la altura de la placa en pixeles.
export default function KairosLogo({ size = 40 }) {
  return (
    <div
      className="logo-placa flex items-center justify-center rounded-2xl"
      style={{ height: size, width: size * 1.35, padding: size * 0.12 }}
    >
      <img src={icono} alt="Kairos Digital Systems" className="h-full w-full object-contain" draggable="false" />
    </div>
  );
}
