<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Presentacion final:
// 1) Tipo de examen (primer parcial, segundo parcial, examen final, segunda instancia y examen
//    de ingreso primera o segunda opcion). Los examenes ya registrados quedan sin tipo.
// 2) Cada examen es de quien lo crea (examenes.creado_por). El creador puede compartirlo con
//    otros docentes o administradores (tabla examen_responsable): ellos tambien lo editan,
//    inscriben, habilitan e importan la lista, pero solo el creador (o un administrador) lo
//    elimina. Los administradores manejan todos los examenes.
return new class extends Migration
{
    public const TIPOS = [
        'primer_parcial',
        'segundo_parcial',
        'examen_final',
        'segunda_instancia',
        'ingreso_primera_opcion',
        'ingreso_segunda_opcion',
    ];

    public function up(): void
    {
        if (! Schema::hasColumn('examenes', 'tipo')) {
            Schema::table('examenes', function (Blueprint $table) {
                $table->string('tipo', 30)->nullable()->after('materia_id');
            });
        }

        $lista = "'".implode("','", self::TIPOS)."'";
        DB::statement('ALTER TABLE examenes DROP CONSTRAINT IF EXISTS chk_examenes_tipo');
        DB::statement("ALTER TABLE examenes ADD CONSTRAINT chk_examenes_tipo CHECK (tipo IS NULL OR tipo IN ($lista))");

        if (! Schema::hasTable('examen_responsable')) {
            Schema::create('examen_responsable', function (Blueprint $table) {
                $table->foreignId('examen_id')->constrained('examenes')->cascadeOnDelete();
                $table->foreignId('usuario_id')->constrained('usuarios')->cascadeOnDelete();
                $table->foreignId('asignado_por')->nullable()->constrained('usuarios')->nullOnDelete();
                $table->timestamp('created_at')->useCurrent();
                $table->primary(['examen_id', 'usuario_id']);
                $table->index('usuario_id');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('examen_responsable');
        DB::statement('ALTER TABLE examenes DROP CONSTRAINT IF EXISTS chk_examenes_tipo');
        if (Schema::hasColumn('examenes', 'tipo')) {
            Schema::table('examenes', function (Blueprint $table) {
                $table->dropColumn('tipo');
            });
        }
    }
};
