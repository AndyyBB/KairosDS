<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\MensajesEstudiante;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

// HU-06: Edicion de estudiantes (Sprint 4, observacion 11 de la licenciada).
// Solo se aceptan el correo institucional y las carreras. El codigo universitario es el
// identificador del estudiante y, junto con el documento de identidad y el nombre, no se
// modifica: si llegan en la peticion se ignoran (no estan en estas reglas).
class UpdateEstudianteRequest extends FormRequest
{
    use MensajesEstudiante {
        messages as mensajesBase;
    }

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $id = $this->route('estudiante')?->id;

        return [
            'correo_institucional' => ['bail', 'sometimes', 'required', 'string', 'max:100', 'email', Rule::unique('estudiantes', 'correo_institucional')->ignore($id)],
            // Presentacion final: el documento solo se puede agregar si el estudiante se importo
            // sin documento (ver EstudianteController@update); si ya tiene uno, se ignora.
            'documento_identidad' => ['bail', 'sometimes', 'nullable', 'string', 'max:20', Rule::unique('estudiantes', 'documento_identidad')->ignore($id)],
            // Presentacion final: el nombre solo se puede agregar si el estudiante se importo sin nombre.
            'nombres' => ['bail', 'sometimes', 'nullable', 'string', 'max:50', "regex:/^[\\pL\\s.'’-]+$/u"],
            'apellidos' => ['bail', 'sometimes', 'nullable', 'string', 'max:50', "regex:/^[\\pL\\s.'’-]+$/u"],
            'carreras' => ['bail', 'sometimes', 'required', 'array', 'min:1'],
            'carreras.*' => ['bail', 'required', 'integer', 'distinct', 'exists:carreras,id'],
        ];
    }

    public function messages(): array
    {
        return [
            ...$this->mensajesBase(),
            'correo_institucional.email' => 'El correo electrónico no es válido.',
        ];
    }
}
