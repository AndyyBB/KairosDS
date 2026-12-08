<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Presentacion final: el personal de control de ingreso solo controla los examenes que le
// asignaron ("Compartir con personal de control de ingreso" en Programar / Editar examen).
// Un examen sin personal asignado solo lo controla un administrador (o el docente que lo
// creo y los docentes con quienes lo compartio, si su rol tiene permiso de control de ingreso).
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('examen_personal_control')) {
            Schema::create('examen_personal_control', function (Blueprint $table) {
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
        Schema::dropIfExists('examen_personal_control');
    }
};
