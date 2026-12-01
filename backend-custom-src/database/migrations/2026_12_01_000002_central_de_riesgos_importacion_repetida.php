<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// Presentacion final: la importacion repetida de una lista de Excel queda en la central de
// riesgos como UN solo registro ("Importación repetida"), no uno por cada estudiante que ya
// estaba inscrito. Los registros "Ya inscrito en el examen" que ya existian se agrupan: uno por
// cada importacion (mismo examen, mismo usuario y misma fecha y hora).
return new class extends Migration
{
    private const MOTIVOS = [
        'No habilitado', 'No inscrito en el examen', 'no encontrado', 'ingreso duplicado',
        'No registrado en el sistema', 'Código QR no válido', 'Ya está rindiendo otro examen',
        'Registro duplicado en la importación', 'Ingreso ya registrado', 'Estudiante expulsado',
        'Situación excepcional registrada', 'Expulsión del examen', 'Situación excepcional',
    ];

    private const ANTERIOR = 'Ya inscrito en el examen';

    private const NUEVO = 'Importación repetida';

    public function up(): void
    {
        DB::transaction(function () {
            $this->restriccion([...self::MOTIVOS, self::ANTERIOR, self::NUEVO]);

            $tipo = DB::table('tipos_incidencia')->where('codigo', 'INSCRIPCION_REPETIDA')->value('id');
            if (! $tipo) {
                $tipo = DB::table('tipos_incidencia')->insertGetId(['codigo' => 'INSCRIPCION_REPETIDA', 'descripcion' => 'Importación repetida de la lista de estudiantes']);
            } else {
                DB::table('tipos_incidencia')->where('id', $tipo)->update(['descripcion' => 'Importación repetida de la lista de estudiantes']);
            }

            $grupos = DB::table('intentos_ingreso')
                ->where('motivo_rechazo', self::ANTERIOR)
                ->selectRaw('examen_id, usuario_id, fecha_hora, count(*) AS total')
                ->groupBy('examen_id', 'usuario_id', 'fecha_hora')
                ->get();

            if ($grupos->isNotEmpty()) {
                // Los intentos no se pueden borrar a mano (HU-26): se habilita solo en esta transaccion.
                DB::statement("SELECT set_config('kairos.borrado_definitivo', 'on', true)");

                foreach ($grupos as $g) {
                    $n = (int) $g->total;
                    $intentoId = DB::table('intentos_ingreso')->insertGetId([
                        'examen_id' => $g->examen_id,
                        'estudiante_id' => null,
                        'codigo_ingresado' => 'Lista de Excel',
                        'motivo_rechazo' => self::NUEVO,
                        'fecha_hora' => $g->fecha_hora,
                        'usuario_id' => $g->usuario_id,
                    ]);
                    DB::table('incidencias')->insert([
                        'examen_id' => $g->examen_id,
                        'estudiante_id' => null,
                        'tipo_incidencia_id' => $tipo,
                        'descripcion' => 'Se intentó importar otra vez una lista de Excel al examen: '
                            .($n === 1 ? '1 estudiante ya estaba inscrito' : "{$n} estudiantes ya estaban inscritos")
                            .' y no se volvieron a inscribir.',
                        'fecha_hora' => $g->fecha_hora,
                        'usuario_id' => $g->usuario_id,
                        'intento_id' => $intentoId,
                    ]);
                }

                $viejos = DB::table('intentos_ingreso')->where('motivo_rechazo', self::ANTERIOR)->pluck('id');
                DB::table('incidencias')->whereIn('intento_id', $viejos)->delete();
                DB::table('intentos_ingreso')->whereIn('id', $viejos)->delete();
            }

            $this->restriccion([...self::MOTIVOS, self::NUEVO]);
        });
    }

    public function down(): void
    {
        $this->restriccion([...self::MOTIVOS, self::ANTERIOR, self::NUEVO], true);
    }

    private function restriccion(array $motivos, bool $noValidar = false): void
    {
        $lista = implode(', ', array_map(fn ($m) => DB::getPdo()->quote($m), $motivos));
        DB::statement('ALTER TABLE intentos_ingreso DROP CONSTRAINT IF EXISTS chk_intentos_motivo');
        DB::statement("ALTER TABLE intentos_ingreso ADD CONSTRAINT chk_intentos_motivo
            CHECK (motivo_rechazo::text = ANY (ARRAY[{$lista}]::text[]))".($noValidar ? ' NOT VALID' : ''));
    }
};
