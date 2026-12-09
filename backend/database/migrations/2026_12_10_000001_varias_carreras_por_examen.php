<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Un examen puede ser para una o varias carreras que llevan la misma materia (por ejemplo,
// Calculo I para Ing. de Sistemas e Ing. Informatica). `examenes.carrera_id` queda como la
// carrera principal (la primera elegida) y `examen_carrera` guarda todas.
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('examen_carrera')) {
            Schema::create('examen_carrera', function ($t) {
                $t->id();
                $t->foreignId('examen_id')->constrained('examenes')->cascadeOnDelete();
                $t->foreignId('carrera_id')->constrained('carreras')->cascadeOnDelete();
                $t->timestamps();
                $t->unique(['examen_id', 'carrera_id']);
            });
        }

        // Los examenes ya programados quedan con su carrera.
        DB::statement('INSERT INTO examen_carrera (examen_id, carrera_id, created_at, updated_at)
            SELECT id, carrera_id, NOW(), NOW() FROM examenes WHERE carrera_id IS NOT NULL
            ON CONFLICT (examen_id, carrera_id) DO NOTHING');
    }

    public function down(): void
    {
        Schema::dropIfExists('examen_carrera');
    }
};
