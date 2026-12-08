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
            // Primero la carrera y luego una materia de su plan de estudios.
            'carrera_id' => ['bail', 'required', 'integer', Rule::exists('carreras', 'id')->where('activo', true)],
            'materia_id' => ['bail', 'required', 'integer', $this->filled('carrera_id')
                ? Rule::exists('carrera_materia', 'materia_id')->where('carrera_id', (int) $this->input('carrera_id'))
                : Rule::exists('materias', 'id')],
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

    public function after(): array
    {
        return [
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
