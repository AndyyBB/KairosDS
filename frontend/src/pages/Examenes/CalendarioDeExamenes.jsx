import CalendarioExamenes from '../../components/CalendarioExamenes';
import Encabezado from '../../components/Encabezado';
import { CalendarIcon } from '../../components/Iconos';

// HU-40: calendario interactivo de examenes. Presentacion final: deja de estar en Inicio
// (que ahora es la pantalla de bienvenida) y pasa a "Exámenes > Calendario de exámenes".
export default function CalendarioDeExamenes() {
  return (
    <div>
      <Encabezado
        icono={<CalendarIcon size={22} />}
        titulo="Calendario de exámenes"
        descripcion="Exámenes programados, en curso y finalizados de cada mes. Haz clic en un examen para ver sus datos."
      />
      <CalendarioExamenes />
    </div>
  );
}
