<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// Presentacion final: la importacion acepta la planilla de cualquier docente, donde solo el
// codigo universitario y el nombre son obligatorios. Muchas planillas no traen el documento de
// identidad, por eso pasa a ser opcional (se puede completar despues en "Editar estudiante"
// o en una importacion posterior). Sigue siendo unico cuando se registra.
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE estudiantes ALTER COLUMN documento_identidad DROP NOT NULL');
    }

    public function down(): void
    {
        // Solo se vuelve a exigir si ningun estudiante quedo sin documento.
        if (! DB::table('estudiantes')->whereNull('documento_identidad')->exists()) {
            DB::statement('ALTER TABLE estudiantes ALTER COLUMN documento_identidad SET NOT NULL');
        }
    }
};
