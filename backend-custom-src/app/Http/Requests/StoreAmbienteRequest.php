<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\MensajesAmbiente;
use Illuminate\Foundation\Http\FormRequest;

class StoreAmbienteRequest extends FormRequest
{
    use MensajesAmbiente;

    public function authorize(): bool
    {
        return true;
    }

    // Presentacion final: el nombre y la ubicacion se validan ya con la primera letra en
    // mayuscula (asi "aula 1" y "Aula 1" se reconocen como el mismo ambiente).
    protected function prepareForValidation(): void
    {
        $this->merge(array_map(
            fn ($v) => is_string($v) ? \App\Support\Texto::primeraMayuscula($v) : $v,
            $this->only(['nombre', 'ubicacion'])
        ));
    }

    public function rules(): array
    {
        return [
            'nombre' => ['bail', 'required', 'string', 'max:50', 'unique:ambientes,nombre'],
            'capacidad_maxima' => ['bail', 'required', 'integer', 'min:1', 'max:1000'],
            'ubicacion' => ['bail', 'required', 'string', 'max:100'],
        ];
    }
}
