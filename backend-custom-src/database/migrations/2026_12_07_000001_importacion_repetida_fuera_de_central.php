<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// Presentacion final (observacion de la ingeniera): una importacion repetida de la lista de
// estudiantes es un error de quien importa (docente o administrador), no un riesgo. Ya no se
// registra en la central de riesgos: se quitan los registros "Importación repetida" (y los
// "Ya inscrito en el examen" que hubieran quedado) con sus incidencias, y su tipo de incidencia.
return new class extends Migration
{
    private const MOTIVOS = [
        'No habilitado', 'No inscrito en el examen', 'no encontrado', 'ingreso duplicado',
        'No registrado en el sistema', 'Código QR no válido', 'Ya está rindiendo otro examen',
        'Registro duplicado en la importación', 'Ingreso ya registrado', 'Estudiante expulsado',
        'Situación excepcional registrada', 'Expulsión del examen', 'Situación excepcional',
    ];

    private const QUITADOS = ['Importación repetida', 'Ya inscrito en el examen'];

    public function up(): void
    {
        DB::transaction(function () {
            $ids = DB::table('intentos_ingreso')->whereIn('motivo_rechazo', self::QUITADOS)->pluck('id');
            if ($ids->isNotEmpty()) {
                // Los intentos no se pueden borrar a mano (HU-26): se habilita solo en esta transaccion.
                DB::statement("SELECT set_config('kairos.borrado_definitivo', 'on', true)");
                DB::table('incidencias')->whereIn('intento_id', $ids)->delete();
                DB::table('intentos_ingreso')->whereIn('id', $ids)->delete();
            }

            $this->restriccion(self::MOTIVOS);

            DB::table('tipos_incidencia')->where('codigo', 'INSCRIPCION_REPETIDA')
                ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('incidencias')->whereColumn('incidencias.tipo_incidencia_id', 'tipos_incidencia.id'))
                ->delete();
        });
    }

    public function down(): void
    {
        $this->restriccion([...self::MOTIVOS, ...self::QUITADOS], true);
    }

    private function restriccion(array $motivos, bool $noValidar = false): void
    {
        $lista = implode(', ', array_map(fn ($m) => DB::getPdo()->quote($m), $motivos));
        DB::statement('ALTER TABLE intentos_ingreso DROP CONSTRAINT IF EXISTS chk_intentos_motivo');
        DB::statement("ALTER TABLE intentos_ingreso ADD CONSTRAINT chk_intentos_motivo
            CHECK (motivo_rechazo::text = ANY (ARRAY[{$lista}]::text[]))".($noValidar ? ' NOT VALID' : ''));
    }
};
