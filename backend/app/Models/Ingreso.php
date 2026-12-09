<?php

namespace App\Models;

use App\Models\Concerns\PrimeraMayuscula;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Ingreso extends Model
{
    use PrimeraMayuscula;

    // Presentacion final: estos textos se guardan con la primera letra en mayuscula.
    protected array $camposPrimeraMayuscula = ['observacion', 'observacion_salida'];

    protected $table = 'ingresos';

    protected $fillable = [
        'habilitacion_id',
        'ambiente_id',
        'metodo_verificacion_id',
        'fecha_hora_ingreso',
        'ambiente_correcto',
        'usuario_id',
        // Sprint 4: salida del examen (para poder ingresar a otro) y observacion del ingreso.
        'fecha_hora_salida',
        'observacion_salida',
        'salida_registrada_por',
        'observacion',
        // Ventana de ingreso: minutos de atraso de un ingreso tardio (null = a tiempo).
        'minutos_tarde',
    ];

    protected $casts = [
        'fecha_hora_ingreso' => 'datetime',
        'fecha_hora_salida' => 'datetime',
        'ambiente_correcto' => 'boolean',
    ];

    public function habilitacion(): BelongsTo
    {
        return $this->belongsTo(Habilitacion::class, 'habilitacion_id');
    }

    public function ambiente(): BelongsTo
    {
        return $this->belongsTo(Ambiente::class, 'ambiente_id');
    }

    public function metodoVerificacion(): BelongsTo
    {
        return $this->belongsTo(MetodoVerificacion::class, 'metodo_verificacion_id');
    }

    public function usuario(): BelongsTo
    {
        return $this->belongsTo(Usuario::class, 'usuario_id');
    }

    public function detalles(): HasMany
    {
        return $this->hasMany(DetalleIngreso::class, 'ingreso_id');
    }

    public function expulsion(): HasOne
    {
        return $this->hasOne(Expulsion::class, 'ingreso_id');
    }
}
