<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Ventana de ingreso del examen (Control de ingreso):
// - examenes.permitir_tardios: si los que llegan despues de la hora de inicio pueden entrar
//   (como tardios, con una incidencia) o no. Se elige en Control de ingreso; por defecto, si.
// - examenes.ingreso_cerrado_en / ingreso_cerrado_por: cierre manual del ingreso ("cerrar la
//   puerta"). El cierre automatico (cuando ingresaron todos los habilitados) no se guarda: se
//   calcula con los ingresos.
// - ingresos.minutos_tarde: minutos de atraso de un ingreso tardio (null = a tiempo).
// - Tipo de incidencia "Ingreso tardio" para la incidencia automatica.
// - Motivos nuevos de la central de riesgos (restriccion chk_intentos_motivo): "Ingreso tardio"
//   (entro despues de la hora de inicio), "Llego despues del inicio" (no entro porque el examen
//   no acepta tardios) e "Ingreso cerrado".
return new class extends Migration
{
    private const MOTIVOS = [
        'No habilitado', 'No inscrito en el examen', 'no encontrado', 'ingreso duplicado',
        'No registrado en el sistema', 'Código QR no válido', 'Ya está rindiendo otro examen',
        'Registro duplicado en la importación', 'Ingreso ya registrado', 'Estudiante expulsado',
        'Situación excepcional registrada', 'Expulsión del examen', 'Situación excepcional',
    ];

    private const NUEVOS = ['Ingreso tardío', 'Llegó después del inicio', 'Ingreso cerrado'];

    public function up(): void
    {
        $this->restriccion([...self::MOTIVOS, ...self::NUEVOS]);

        Schema::table('examenes', function ($t) {
            if (! Schema::hasColumn('examenes', 'permitir_tardios')) {
                $t->boolean('permitir_tardios')->default(true);
            }
            if (! Schema::hasColumn('examenes', 'ingreso_cerrado_en')) {
                $t->timestamp('ingreso_cerrado_en')->nullable();
            }
            if (! Schema::hasColumn('examenes', 'ingreso_cerrado_por')) {
                $t->foreignId('ingreso_cerrado_por')->nullable()->constrained('usuarios')->nullOnDelete();
            }
        });

        Schema::table('ingresos', function ($t) {
            if (! Schema::hasColumn('ingresos', 'minutos_tarde')) {
                $t->integer('minutos_tarde')->nullable();
            }
        });

        if (! DB::table('tipos_incidencia')->where('codigo', 'INGRESO_TARDIO')->exists()) {
            DB::table('tipos_incidencia')->insert([
                'codigo' => 'INGRESO_TARDIO',
                'descripcion' => 'Ingreso tardío',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        Schema::table('examenes', function ($t) {
            if (Schema::hasColumn('examenes', 'ingreso_cerrado_por')) {
                $t->dropConstrainedForeignId('ingreso_cerrado_por');
            }
            $t->dropColumn(array_values(array_filter(['permitir_tardios', 'ingreso_cerrado_en'], fn ($c) => Schema::hasColumn('examenes', $c))));
        });
        if (Schema::hasColumn('ingresos', 'minutos_tarde')) {
            Schema::table('ingresos', fn ($t) => $t->dropColumn('minutos_tarde'));
        }
        // El tipo de incidencia se conserva: puede tener incidencias registradas. Los intentos con
        // los motivos nuevos no se borran (no se pueden borrar): la restriccion queda sin validar.
        $this->restriccion(self::MOTIVOS, true);
    }

    private function restriccion(array $motivos, bool $noValidar = false): void
    {
        $lista = implode(', ', array_map(fn ($m) => DB::getPdo()->quote($m), $motivos));
        DB::statement('ALTER TABLE intentos_ingreso DROP CONSTRAINT IF EXISTS chk_intentos_motivo');
        DB::statement("ALTER TABLE intentos_ingreso ADD CONSTRAINT chk_intentos_motivo
            CHECK (motivo_rechazo::text = ANY (ARRAY[{$lista}]::text[]))".($noValidar ? ' NOT VALID' : ''));
    }
};
