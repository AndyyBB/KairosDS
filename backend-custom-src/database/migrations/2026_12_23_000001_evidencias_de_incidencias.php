<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Observacion de la licenciada: al registrar una incidencia tambien se puede registrar una
// EVIDENCIA (foto o PDF), distinta de la descripcion. El archivo se guarda en la base de datos
// (en base64) para que no dependa de permisos de carpetas del servidor y entre en los respaldos.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('evidencias_incidencia', function (Blueprint $table) {
            $table->id();
            $table->foreignId('incidencia_id')->constrained('incidencias')->cascadeOnDelete();
            $table->string('nombre', 150);
            $table->string('tipo_mime', 60);
            $table->unsignedInteger('tamano');
            $table->longText('contenido');
            $table->foreignId('usuario_id')->nullable()->constrained('usuarios')->nullOnDelete();
            $table->timestamps();
            $table->index('incidencia_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('evidencias_incidencia');
    }
};
