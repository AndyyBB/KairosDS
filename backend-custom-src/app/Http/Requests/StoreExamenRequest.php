<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\ValidaExamen;
use App\Models\Examen;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StoreExamenRequest extends FormRequest
{
    use ValidaExamen;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $hoy = now('America/La_Paz')->toDateString();

        return [
            // Presentacion final: tipo de examen y usuarios con quienes se comparte.
            'tipo' => ['bail', 'required', Rule::in(array_keys(Examen::TIPOS))],
            'responsables' => ['nullable', 'array'],
            'responsables.*' => ['bail', 'integer', 'distinct', $this->reglaResponsable()],
            'personal_control' => ['nullable', 'array'],
            'personal_control.*' => ['bail', 'integer', 'distinct', $this->reglaPersonalControl()],
            // Primero una o varias carreras y luego una materia que lleven todas ellas.
            'carreras' => ['bail', 'required', 'array', 'min:1'],
            'carreras.*' => ['bail', 'integer', 'distinct', Rule::exists('carreras', 'id')->where('activo', true)],
            'carrera_id' => ['nullable', 'integer'],
            'materia_id' => ['bail', 'required', 'integer', 'exists:materias,id'],
            'ambientes' => ['bail', 'required', 'array', 'min:1'],
            // Sprint 4 (observacion 16): un ambiente eliminado (NO ACTIVO) ya no se usa.
            'ambientes.*' => ['bail', 'required', 'integer', 'distinct', Rule::exists('ambientes', 'id')->where('activo', true)],
            'fecha' => ['bail', 'required', 'date_format:Y-m-d', 'after_or_equal:'.$hoy],
            'hora_inicio' => ['bail', 'required', 'date_format:H:i'],
            'duracion_min' => ['bail', 'required', 'integer', 'between:5,300'],
            'normas' => ['nullable', 'array'],
            'normas.*.tipo' => ['required_with:normas', 'in:general,particular'],
            'normas.*.estudiante_id' => ['nullable', 'integer', 'exists:estudiantes,id'],
            'normas.*.descripcion' => ['required_with:normas', 'string', 'max:500'],
        ];
    }

    // Compatibilidad: si llega solo carrera_id se toma como la unica carrera. La carrera
    // principal (carrera_id) es siempre la primera de la lista.
    protected function prepareForValidation(): void
    {
        $carreras = $this->input('carreras');
        if (! is_array($carreras) && $this->filled('carrera_id')) {
            $carreras = [$this->input('carrera_id')];
        }
        if (is_array($carreras)) {
            $carreras = array_values(array_filter($carreras, fn ($c) => $c !== null && $c !== ''));
            $this->merge(['carreras' => $carreras, 'carrera_id' => $carreras[0] ?? null]);
        }
    }

    public function after(): array
    {
        return [
            // La materia tiene que estar en el plan de TODAS las carreras elegidas.
            function (Validator $validator) {
                if ($validator->errors()->hasAny(['carreras', 'carreras.*', 'materia_id'])) {
                    return;
                }
                $carreras = array_map('intval', (array) $this->input('carreras'));
                $con = \Illuminate\Support\Facades\DB::table('carrera_materia')
                    ->where('materia_id', (int) $this->input('materia_id'))
                    ->whereIn('carrera_id', $carreras)
                    ->distinct()->count('carrera_id');
                if ($con < count($carreras)) {
                    $validator->errors()->add('materia_id', count($carreras) === 1
                        ? 'La materia elegida no pertenece a la carrera seleccionada.'
                        : 'La materia elegida no está en el plan de todas las carreras seleccionadas.');
                }
            },
            fn (Validator $validator) => $this->validarHoraFutura(
                $validator,
                $this->input('fecha'),
                $this->input('hora_inicio'),
            ),
            fn (Validator $validator) => $this->validarAmbienteLibre(
                $validator,
                (array) $this->input('ambientes', []),
                $this->input('fecha'),
                $this->input('hora_inicio'),
                $this->input('duracion_min'),
            ),
        ];
    }
}
