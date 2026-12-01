<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// Presentacion final: si se importa otra vez una lista con estudiantes que YA estaban inscritos
// en el examen, no se vuelven a inscribir y quedan en la central de riesgos ("Ya inscrito en el
// examen"), con una incidencia de tipo "Estudiante ya inscrito (importación repetida)".
return new class extends Migration
{
    private const MOTIVOS = [
        'No habilitado', 'No inscrito en el examen', 'no encontrado', 'ingreso duplicado',
        'No registrado en el sistema', 'Código QR no válido', 'Ya está rindiendo otro examen',
        'Registro duplicado en la importación', 'Ingreso ya registrado', 'Estudiante expulsado',
        'Situación excepcional registrada', 'Expulsión del examen', 'Situación excepcional',
    ];

    public function up(): void
    {
        $this->restriccion([...self::MOTIVOS, 'Ya inscrito en el examen']);
        DB::table('tipos_incidencia')->updateOrInsert(
            ['codigo' => 'INSCRIPCION_REPETIDA'],
            ['descripcion' => 'Estudiante ya inscrito (importación repetida)']
        );
    }

    public function down(): void
    {
        $this->restriccion(self::MOTIVOS, true);
        DB::table('tipos_incidencia')->where('codigo', 'INSCRIPCION_REPETIDA')
            ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('incidencias')->whereColumn('incidencias.tipo_incidencia_id', 'tipos_incidencia.id'))
            ->delete();
    }

    private function restriccion(array $motivos, bool $noValidar = false): void
    {
        $lista = implode(', ', array_map(fn ($m) => DB::getPdo()->quote($m), $motivos));
        DB::statement('ALTER TABLE intentos_ingreso DROP CONSTRAINT IF EXISTS chk_intentos_motivo');
        DB::statement("ALTER TABLE intentos_ingreso ADD CONSTRAINT chk_intentos_motivo
            CHECK (motivo_rechazo::text = ANY (ARRAY[{$lista}]::text[]))".($noValidar ? ' NOT VALID' : ''));
    }
};
