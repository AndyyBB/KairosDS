<?php

namespace App\Models;

use App\Models\Concerns\PrimeraMayuscula;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Incidencia extends Model
{
    use PrimeraMayuscula;

    // Presentacion final: estos textos se guardan con la primera letra en mayuscula.
    protected array $camposPrimeraMayuscula = ['descripcion'];

    protected $table = 'incidencias';

    protected $fillable = [
        'examen_id',
        'estudiante_id',
        'tipo_incidencia_id',
        'ambiente_destino_id',
        'descripcion',
        'fecha_hora',
        'usuario_id',
        // Sprint 4: intento de ingreso (central de riesgos) que origino la incidencia.
        'intento_id',
    ];

    protected $casts = ['fecha_hora' => 'datetime'];

    public function examen(): BelongsTo
    {
        return $this->belongsTo(Examen::class, 'examen_id');
    }

    public function estudiante(): BelongsTo
    {
        return $this->belongsTo(Estudiante::class, 'estudiante_id');
    }

    public function tipoIncidencia(): BelongsTo
    {
        return $this->belongsTo(TipoIncidencia::class, 'tipo_incidencia_id');
    }

    public function usuario(): BelongsTo
    {
        return $this->belongsTo(Usuario::class, 'usuario_id');
    }

    // HU-25: ambiente de destino en un cambio de ambiente.
    public function ambienteDestino(): BelongsTo
    {
        return $this->belongsTo(Ambiente::class, 'ambiente_destino_id');
    }

    // Observacion de la licenciada: evidencias (fotos o PDF) de la incidencia.
    public function evidencias(): HasMany
    {
        return $this->hasMany(EvidenciaIncidencia::class, 'incidencia_id')->orderBy('id');
    }
}
