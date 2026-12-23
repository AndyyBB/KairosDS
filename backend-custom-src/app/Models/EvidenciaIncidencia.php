<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

// Observacion de la licenciada: evidencia (foto o PDF) de una incidencia.
class EvidenciaIncidencia extends Model
{
    protected $table = 'evidencias_incidencia';

    protected $fillable = ['incidencia_id', 'nombre', 'tipo_mime', 'tamano', 'contenido', 'usuario_id'];

    // El contenido (base64) solo se envia al descargar la evidencia.
    protected $hidden = ['contenido'];

    public function incidencia(): BelongsTo
    {
        return $this->belongsTo(Incidencia::class, 'incidencia_id');
    }

    public function usuario(): BelongsTo
    {
        return $this->belongsTo(Usuario::class, 'usuario_id');
    }
}
