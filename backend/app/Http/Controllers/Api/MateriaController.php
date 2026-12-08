<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Materia;
use Illuminate\Http\Request;

class MateriaController extends Controller
{
    public function index(Request $request)
    {
        // Por defecto solo las materias activas; ?todas=1 incluye las desactivadas.
        // ?carrera_id= devuelve el plan de esa carrera (materias compartidas incluidas) con su
        // semestre en esa carrera. ?con_carreras=1 agrega las carreras de cada materia, para que
        // "Programar examen" filtre por carrera sin volver a consultar.
        if ($carreraId = $request->query('carrera_id')) {
            return Materia::with('carrera')
                ->join('carrera_materia as cm', 'cm.materia_id', '=', 'materias.id')
                ->where('cm.carrera_id', $carreraId)
                ->when(! $request->boolean('todas'), fn ($q) => $q->where('materias.activo', true))
                ->select('materias.*', 'cm.nivel as nivel')
                ->orderByRaw('cm.nivel IS NULL, cm.nivel')
                ->orderBy('materias.nombre')
                ->get();
        }

        return Materia::with('carrera')
            ->when($request->boolean('con_carreras'), fn ($q) => $q->with('carreras:id,codigo,nombre'))
            ->when(! $request->boolean('todas'), fn ($q) => $q->where('activo', true))
            // Primero Ing. de Sistemas, luego las demas carreras.
            ->orderByRaw("carrera_id <> (SELECT id FROM carreras WHERE codigo = 'SIS' LIMIT 1)")
            ->orderBy('carrera_id')
            ->orderByRaw('nivel IS NULL, nivel')
            ->orderBy('nombre')
            ->get();
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'sigla' => ['required', 'string', 'max:15', 'unique:materias,sigla'],
            'nombre' => ['required', 'string', 'max:100'],
            'carrera_id' => ['required', 'integer', 'exists:carreras,id'],
        ]);

        $materia = Materia::create($data);
        $materia->carreras()->syncWithoutDetaching([$materia->carrera_id => ['nivel' => $materia->nivel]]);

        return response()->json($materia, 201);
    }

    public function show(Materia $materia)
    {
        return $materia->load('carrera');
    }

    public function update(Request $request, Materia $materia)
    {
        $data = $request->validate([
            'sigla' => ['sometimes', 'required', 'string', 'max:15'],
            'nombre' => ['sometimes', 'required', 'string', 'max:100'],
            'carrera_id' => ['sometimes', 'required', 'integer', 'exists:carreras,id'],
            'activo' => ['sometimes', 'boolean'],
        ]);

        $materia->update($data);

        return $materia;
    }

    public function destroy(Materia $materia)
    {
        $materia->update(['activo' => false]);

        return response()->json(['message' => 'Materia desactivada.']);
    }
}
