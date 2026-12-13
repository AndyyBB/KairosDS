<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Prueba con la licenciada: el examen no empieza a la hora programada sino cuando se toca
// "Iniciar examen" en Control de ingreso (los estudiantes siguen entrando y acomodandose).
// Desde ese momento los que llegan entran como tardios. El examen termina igual a la hora
// programada (hora de inicio + duracion).
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('examenes', function (Blueprint $table) {
            $table->timestamp('iniciado_en')->nullable();
            $table->foreignId('iniciado_por')->nullable()->constrained('usuarios')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('examenes', function (Blueprint $table) {
            $table->dropConstrainedForeignId('iniciado_por');
            $table->dropColumn('iniciado_en');
        });
    }
};
