<?php

namespace App\Models;

use App\Models\Concerns\PrimeraMayuscula;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Ambiente extends Model
{
    use PrimeraMayuscula;

    // Presentacion final: estos textos se guardan con la primera letra en mayuscula.
    protected array $camposPrimeraMayuscula = ['nombre', 'ubicacion'];

    protected $table = 'ambientes';

    protected $fillable = ['nombre', 'capacidad_maxima', 'ubicacion', 'activo'];

    protected $casts = ['activo' => 'boolean'];

    public function examenes(): HasMany
    {
        return $this->hasMany(Examen::class, 'ambiente_id');
    }
}
