<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Examen;
use App\Models\Expulsion;
use App\Models\Habilitacion;
use App\Models\Ingreso;
use App\Models\IntentoIngreso;
use App\Support\BuscarEstudiante;
use App\Support\Formato;
use App\Support\Historial;
use App\Support\Riesgo;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

// Sprint 3: HU-19 (Reporte de asistencia), HU-20 (Reporte de ausentismo), HU-21 (Reporte
// de intentos de ingreso indebido) y HU-22 (Reporte de estudiantes registrados por
// examen). Solo para los roles Administrador y Docente (ver routes/api.php). La
// exportacion a PDF y Excel se hace en el navegador con estos mismos datos.
class ReporteController extends Controller
{
    private const MSG_RANGO = 'La fecha Desde no puede ser posterior a la fecha Hasta.';

    private function porcentaje(int $parte, int $total): string
    {
        return $total > 0 ? number_format($parte * 100 / $total, 1, ',', '').' %' : '0,0 %';
    }

    private function validarRango(Request $request): array
    {
        $data = $request->validate([
            'desde' => ['nullable', 'date'],
            'hasta' => ['nullable', 'date'],
        ], [
            'desde.date' => 'La fecha Desde no es válida.',
            'hasta.date' => 'La fecha Hasta no es válida.',
        ]);
        if (! empty($data['desde']) && ! empty($data['hasta']) && $data['desde'] > $data['hasta']) {
            abort(response()->json(['message' => self::MSG_RANGO, 'errors' => ['desde' => [self::MSG_RANGO]]], 422));
        }

        return [$data['desde'] ?? null, $data['hasta'] ?? null];
    }

    // Examenes para los selectores de los reportes (los mas recientes primero).
    public function examenes()
    {
        return Examen::with(['materia', 'ambiente', 'ambientes'])
            ->where('estado', '!=', 'cancelado')
            ->orderByDesc('fecha')
            ->orderByDesc('hora_inicio')
            ->limit(300)
            ->get()
            ->map(fn (Examen $e) => Formato::examen($e))
            ->values();
    }

    // HU-19
    public function asistencia(Request $request, Examen $examen)
    {
        $habilitados = Habilitacion::where('examen_id', $examen->id)->where('habilitado', true)->count();
        $ingresos = Ingreso::with(['habilitacion.estudiante.carreras', 'habilitacion.estudiante.carrera', 'ambiente', 'expulsion'])
            ->whereHas('habilitacion', fn ($q) => $q->where('examen_id', $examen->id))
            ->orderBy('fecha_hora_ingreso')
            ->orderBy('id')
            ->get();

        $filas = $ingresos->values()->map(function (Ingreso $i, $n) {
            $e = $i->habilitacion?->estudiante;
            $d = $e ? BuscarEstudiante::datos($e) : [];

            return [
                'n' => $n + 1,
                'nombre' => $d['nombre_completo'] ?? '',
                'codigo' => $d['codigo_universitario'] ?? '',
                'documento' => $d['documento_identidad'] ?? '',
                'carrera' => $d['carrera'] ?? '',
                'hora_ingreso' => Formato::hora($i->fecha_hora_ingreso),
                // Ventana de ingreso: a tiempo o tardio (minutos despues de la hora de inicio).
                'minutos_tarde' => $i->minutos_tarde,
                'llegada' => $i->minutos_tarde > 0 ? "Tardío ({$i->minutos_tarde} min)" : 'A tiempo',
                'ambiente' => $i->ambiente?->nombre,
                'expulsado' => (bool) $i->expulsion,
                'hora_expulsion' => $i->expulsion ? Formato::hora($i->expulsion->fecha_hora) : null,
            ];
        });

        Historial::registrar('Generar reporte', 'Reportes', 'Reporte de asistencia de '.Historial::examen($examen));

        return response()->json([
            'examen' => Formato::examen($examen),
            'filas' => $filas,
            'resumen' => [
                'asistentes' => $filas->count(),
                'habilitados' => $habilitados,
                'porcentaje' => $this->porcentaje($filas->count(), $habilitados),
                'primer_ingreso' => $filas->first()['hora_ingreso'] ?? null,
                'ultimo_ingreso' => $filas->last()['hora_ingreso'] ?? null,
                'expulsados' => $filas->where('expulsado', true)->count(),
                'tardios' => $filas->filter(fn ($f) => $f['minutos_tarde'] > 0)->count(),
                // Lapso de ingreso: del primer al ultimo ingreso registrado (minutos).
                'duracion_ingreso' => $ingresos->count() > 1
                    ? (int) round(($ingresos->last()->fecha_hora_ingreso->getTimestamp() - $ingresos->first()->fecha_hora_ingreso->getTimestamp()) / 60)
                    : null,
            ],
            'generado' => Formato::generado($request->user()),
        ]);
    }

    // Reporte de examen (prueba con la licenciada): reporte completo de un examen con el
    // resumen general, los asistentes (a tiempo / tardios), los ausentes y la central de
    // riesgos (riesgo alto y medio, con o sin incidencia).
    public function examenCompleto(Request $request, Examen $examen)
    {
        Historial::registrar('Generar reporte', 'Reportes', 'Reporte de examen de '.Historial::examen($examen));

        return response()->json($this->datosExamenCompleto($request, $examen));
    }

    // ---------------- Monitoreo del examen en curso ----------------
    // Observacion de la licenciada: hay que diferenciar el reporte de un examen (ya rendido) del
    // reporte del examen EN CURSO (monitoreo): este se abre directo con los examenes de hoy, sin
    // volver a elegirlo desde Examenes, y se actualiza solo mientras dura el examen.

    // Examenes de hoy que el usuario controla: primero los que estan en curso.
    public function monitoreoExamenes(Request $request)
    {
        $hoy = Carbon::now('America/La_Paz')->toDateString();
        $control = app(ControlIngresoController::class);

        return Examen::with(['materia', 'ambiente', 'ambientes'])
            ->controlablesPor($request->user())
            ->whereDate('fecha', $hoy)
            ->where('estado', '!=', 'cancelado')
            ->orderBy('hora_inicio')
            ->orderBy('id')
            ->get()
            ->map(fn (Examen $e) => $control->resumenParaMonitoreo($e))
            // En curso (iniciados y sin terminar), luego por iniciar y al final los terminados.
            ->sortBy(fn ($e) => [$e['terminado'] ? 2 : ($e['iniciado'] ? 0 : 1), $e['hora']])
            ->values();
    }

    // Datos en vivo del examen (no se guarda en el historial: se consulta cada pocos segundos).
    public function monitoreo(Request $request, Examen $examen)
    {
        if ($sinPermiso = ControlIngresoController::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }
        $datos = $this->datosExamenCompleto($request, $examen);
        $datos['ventana'] = app(ControlIngresoController::class)->ventanaDe($examen);

        return response()->json($datos);
    }

    private function datosExamenCompleto(Request $request, Examen $examen): array
    {
        $examen->loadMissing(['materia', 'ambiente', 'ambientes', 'creador', 'iniciadoPor', 'terminadoPor']);

        $habilitaciones = Habilitacion::with(['estudiante.carreras', 'estudiante.carrera'])
            ->where('examen_id', $examen->id)
            ->where('habilitado', true)
            ->get();
        $ingresos = Ingreso::with(['habilitacion.estudiante.carreras', 'habilitacion.estudiante.carrera', 'ambiente', 'expulsion', 'usuario'])
            ->whereHas('habilitacion', fn ($q) => $q->where('examen_id', $examen->id))
            ->orderBy('fecha_hora_ingreso')
            ->orderBy('id')
            ->get();

        // Asistentes (a tiempo o tardios).
        $asistentes = $ingresos->values()->map(function (Ingreso $i, $n) {
            $e = $i->habilitacion?->estudiante;
            $d = $e ? BuscarEstudiante::datos($e) : [];

            return [
                'n' => $n + 1,
                'nombre' => $d['nombre_completo'] ?? '',
                'codigo' => $d['codigo_universitario'] ?? '',
                'documento' => $d['documento_identidad'] ?? '',
                'carrera' => $d['carrera'] ?? '',
                'hora_ingreso' => Formato::hora($i->fecha_hora_ingreso),
                'minutos_tarde' => (int) $i->minutos_tarde,
                'llegada' => $i->minutos_tarde > 0 ? "Tardío ({$i->minutos_tarde} min)" : 'A tiempo',
                'ambiente' => $i->ambiente?->nombre,
                'registrado_por' => $i->usuario?->nombre_completo,
                'observacion' => $i->expulsion ? 'Expulsado a las '.Formato::hora($i->expulsion->fecha_hora) : '',
            ];
        });

        // Ausentes: habilitados sin ingreso.
        $conIngreso = $ingresos->pluck('habilitacion_id')->all();
        $ausentes = $habilitaciones
            ->reject(fn ($h) => in_array($h->id, $conIngreso, true) || ! $h->estudiante)
            ->map(fn ($h) => BuscarEstudiante::datos($h->estudiante))
            ->sortBy('nombre_completo', SORT_NATURAL | SORT_FLAG_CASE)
            ->values()
            ->map(fn ($d, $n) => [
                'n' => $n + 1,
                'nombre' => $d['nombre_completo'],
                'codigo' => $d['codigo_universitario'],
                'documento' => $d['documento_identidad'],
                'carrera' => $d['carrera'],
                'correo' => $d['correo_institucional'],
            ]);

        // Central de riesgos del examen.
        $intentos = IntentoIngreso::with(['estudiante', 'usuario', 'incidencia' => fn ($q) => $q->withCount('evidencias'), 'incidencia.tipoIncidencia', 'incidencia.usuario'])
            ->where('examen_id', $examen->id)
            ->orderBy('fecha_hora')
            ->orderBy('id')
            ->get()
            ->values()
            ->map(function (IntentoIngreso $i, $n) {
                $inc = $i->incidencia;
                $codigoTipo = $inc?->tipoIncidencia?->codigo;

                return [
                    'n' => $n + 1,
                    'hora' => Formato::hora($i->fecha_hora),
                    'codigo' => $i->codigo_ingresado ?: $i->estudiante?->codigo_universitario,
                    'nombre' => $i->estudiante?->nombre_completo ?? 'Persona no registrada',
                    'motivo' => $this->motivoIntento($i->motivo_rechazo),
                    'nivel' => Riesgo::nivel($i->motivo_rechazo),
                    'incidencia' => $inc
                        ? (ControlIngresoController::TIPOS_RIESGO[$codigoTipo] ?? $inc->tipoIncidencia?->descripcion ?? 'Incidencia')
                        : 'Sin incidencia',
                    'descripcion' => $inc ? (string) Riesgo::limpiarDescripcion($inc->descripcion) : '',
                    'verificado_por' => $i->usuario?->nombre_completo,
                    'con_incidencia' => (bool) $inc,
                    // Observacion de la licenciada: evidencias (fotos o PDF) de la incidencia.
                    'incidencia_id' => $inc?->id,
                    'evidencias' => (int) ($inc->evidencias_count ?? 0),
                ];
            });

        $habilitados = $habilitaciones->count();
        $tardios = $asistentes->filter(fn ($f) => $f['minutos_tarde'] > 0)->count();
        $inicio = Carbon::parse($examen->fecha->format('Y-m-d').' '.substr((string) $examen->hora_inicio, 0, 5), 'America/La_Paz');
        // El tiempo efectivo corre desde "Iniciar examen".
        $fin = $examen->finEfectivo();
        $iniciado = $examen->iniciado_en ? Carbon::parse($examen->iniciado_en)->setTimezone('America/La_Paz') : null;

        return [
            'examen' => Formato::examen($examen) + [
                'tipo' => $examen->tipo_nombre,
                'docente' => $examen->creador?->nombre_completo,
                'fin' => $fin->format('H:i'),
                'inicio_real' => $iniciado?->format('H:i'),
                'iniciado_por' => $examen->iniciadoPor?->nombre_completo,
                // "Terminar examen": terminado a mano antes de cumplir su duracion.
                'terminado_por' => $examen->terminado_en ? ($examen->terminadoPor?->nombre_completo ?? 'un usuario') : null,
            ],
            'resumen' => [
                'habilitados' => $habilitados,
                'asistentes' => $asistentes->count(),
                'a_tiempo' => $asistentes->count() - $tardios,
                'tardios' => $tardios,
                'ausentes' => $ausentes->count(),
                'porcentaje_asistencia' => $this->porcentaje($asistentes->count(), $habilitados),
                'porcentaje_ausentismo' => $this->porcentaje($ausentes->count(), $habilitados),
                'primer_ingreso' => $asistentes->first()['hora_ingreso'] ?? null,
                'ultimo_ingreso' => $asistentes->last()['hora_ingreso'] ?? null,
                'duracion_ingreso' => $ingresos->count() > 1
                    ? (int) round(($ingresos->last()->fecha_hora_ingreso->getTimestamp() - $ingresos->first()->fecha_hora_ingreso->getTimestamp()) / 60)
                    : null,
                'expulsados' => $asistentes->filter(fn ($f) => $f['observacion'] !== '')->count(),
                'intentos' => $intentos->count(),
                'riesgo_alto' => $intentos->where('nivel', 'Alto')->count(),
                'riesgo_medio' => $intentos->where('nivel', 'Medio')->count(),
                'con_incidencia' => $intentos->where('con_incidencia', true)->count(),
                'sin_incidencia' => $intentos->where('con_incidencia', false)->count(),
                'por_motivo' => $intentos->countBy('motivo')->map(fn ($c, $m) => ['motivo' => $m, 'cantidad' => $c])->sortByDesc('cantidad')->values(),
            ],
            'asistentes' => $asistentes,
            'ausentes' => $ausentes,
            'intentos' => $intentos,
            'generado' => Formato::generado($request->user()),
        ];
    }

    // HU-20
    public function ausentismo(Request $request, Examen $examen)
    {
        $habilitaciones = Habilitacion::with(['estudiante.carreras', 'estudiante.carrera'])
            ->where('examen_id', $examen->id)
            ->where('habilitado', true)
            ->get();
        $conIngreso = Ingreso::whereIn('habilitacion_id', $habilitaciones->pluck('id'))->pluck('habilitacion_id')->all();

        $filas = $habilitaciones
            ->reject(fn ($h) => in_array($h->id, $conIngreso, true) || ! $h->estudiante)
            ->map(fn ($h) => BuscarEstudiante::datos($h->estudiante))
            ->sortBy('nombre_completo', SORT_NATURAL | SORT_FLAG_CASE)
            ->values()
            ->map(fn ($d, $n) => [
                'n' => $n + 1,
                'nombre' => $d['nombre_completo'],
                'codigo' => $d['codigo_universitario'],
                'documento' => $d['documento_identidad'],
                'carrera' => $d['carrera'],
                'correo' => $d['correo_institucional'],
            ]);

        Historial::registrar('Generar reporte', 'Reportes', 'Reporte de ausentismo de '.Historial::examen($examen));

        return response()->json([
            'examen' => Formato::examen($examen),
            'filas' => $filas,
            'resumen' => [
                'ausentes' => $filas->count(),
                'habilitados' => $habilitaciones->count(),
                'porcentaje' => $this->porcentaje($filas->count(), $habilitaciones->count()),
            ],
            'finalizado' => $examen->estado_actual === 'finalizado',
            'generado' => Formato::generado($request->user()),
        ]);
    }

    // HU-21 (presentacion final: reporte "Central de riesgos"). Todos los intentos de ingreso
    // que no corresponden, con su nivel de riesgo, antecedentes (reincidencia) y la incidencia
    // registrada. Filtros: examen, fechas, nivel (Alto / Medio) e incidencia (con / sin).
    public function intentos(Request $request)
    {
        [$desde, $hasta] = $this->validarRango($request);
        $examenId = $request->query('examen_id');
        $nivel = in_array($request->query('nivel'), ['Alto', 'Medio'], true) ? $request->query('nivel') : null;
        $conIncidencia = in_array($request->query('incidencia'), ['con', 'sin'], true) ? $request->query('incidencia') : null;
        [$ini, $fin] = Formato::rangoDias($desde, $hasta);

        $intentos = IntentoIngreso::with(['estudiante', 'usuario', 'examen.materia', 'incidencia.tipoIncidencia', 'incidencia.usuario'])
            ->when($examenId, fn ($q) => $q->where('examen_id', $examenId))
            ->when($ini, fn ($q) => $q->where('fecha_hora', '>=', $ini))
            ->when($fin, fn ($q) => $q->where('fecha_hora', '<=', $fin))
            ->when($conIncidencia === 'con', fn ($q) => $q->has('incidencia'))
            ->when($conIncidencia === 'sin', fn ($q) => $q->doesntHave('incidencia'))
            ->orderByDesc('fecha_hora')
            ->orderByDesc('id')
            ->limit(2000)
            ->get()
            ->when($nivel, fn ($c) => $c->filter(fn (IntentoIngreso $i) => Riesgo::nivel($i->motivo_rechazo) === $nivel));

        // Antecedentes: cuantas veces aparece el mismo codigo o documento (en cualquier examen).
        $antecedentes = IntentoIngreso::whereIn('codigo_ingresado', $intentos->pluck('codigo_ingresado')->unique())
            ->selectRaw('codigo_ingresado, count(*) AS total')
            ->groupBy('codigo_ingresado')
            ->pluck('total', 'codigo_ingresado');

        $filas = $intentos->map(function (IntentoIngreso $i) use ($antecedentes) {
            $veces = (int) ($antecedentes[$i->codigo_ingresado] ?? 1);
            $inc = $i->incidencia;

            return [
                'fecha' => Formato::fecha($i->fecha_hora),
                'hora' => Formato::hora($i->fecha_hora),
                'codigo' => $i->codigo_ingresado ?: $i->estudiante?->codigo_universitario,
                'nombre' => $i->estudiante?->nombre_completo ?? 'Persona no registrada',
                'examen' => $i->examen ? Historial::examen($i->examen) : '',
                'motivo' => $this->motivoIntento($i->motivo_rechazo),
                'nivel' => Riesgo::nivel($i->motivo_rechazo),
                'antecedentes' => $veces > 1 ? "{$veces} intentos (reincidente)" : 'Primer intento',
                'verificado_por' => $i->usuario?->nombre_completo,
                'incidencia' => $inc
                    ? ($inc->tipoIncidencia?->descripcion ?? 'Incidencia').' — '.Riesgo::limpiarDescripcion($inc->descripcion)
                        .($inc->usuario ? ' (registrada por '.$inc->usuario->nombre_completo.')' : '')
                    : 'Sin incidencia',
                'con_incidencia' => (bool) $inc,
            ];
        })->values();

        $examen = $examenId ? Examen::find($examenId) : null;
        Historial::registrar('Generar reporte', 'Reportes', 'Reporte de la central de riesgos ('
            .($examen ? Historial::examen($examen) : 'todos los exámenes').')');

        return response()->json([
            'filas' => $filas,
            'resumen' => [
                'total' => $filas->count(),
                'alto' => $filas->where('nivel', 'Alto')->count(),
                'medio' => $filas->where('nivel', 'Medio')->count(),
                'con_incidencia' => $filas->where('con_incidencia', true)->count(),
                'sin_incidencia' => $filas->where('con_incidencia', false)->count(),
                'reincidentes' => $filas->filter(fn ($f) => str_contains($f['antecedentes'], 'reincidente'))->pluck('codigo')->unique()->count(),
                'por_motivo' => $filas->countBy('motivo')->map(fn ($c, $m) => ['motivo' => $m, 'cantidad' => $c])->values(),
            ],
            'examen' => $examen ? Formato::examen($examen) : null,
            'generado' => Formato::generado($request->user()),
        ]);
    }

    private function motivoIntento(?string $motivo): string
    {
        $m = mb_strtolower(trim((string) $motivo));

        return match (true) {
            str_contains($m, 'no inscrito') => 'No inscrito en el examen',
            str_contains($m, 'no habilitado') => 'No habilitado',
            $m === 'ingreso duplicado' => Riesgo::INGRESO_REPETIDO,
            $m === 'no encontrado' => 'No registrado en el sistema',
            default => $motivo ? mb_strtoupper(mb_substr($motivo, 0, 1)).mb_substr($motivo, 1) : 'Sin motivo',
        };
    }

    // HU-22
    public function registrados(Request $request)
    {
        [$desde, $hasta] = $this->validarRango($request);

        $examenes = Examen::with(['materia', 'ambiente', 'ambientes'])
            ->where('estado', '!=', 'cancelado')
            ->when($desde, fn ($q) => $q->whereDate('fecha', '>=', $desde))
            ->when($hasta, fn ($q) => $q->whereDate('fecha', '<=', $hasta))
            ->orderBy('fecha')
            ->orderBy('hora_inicio')
            ->limit(500)
            ->get();
        $ids = $examenes->pluck('id');

        $inscritos = DB::table('inscripciones_examen')->whereIn('examen_id', $ids)
            ->selectRaw('examen_id, COUNT(*) AS n')->groupBy('examen_id')->pluck('n', 'examen_id');
        $habilitados = DB::table('habilitaciones')->whereIn('examen_id', $ids)->where('habilitado', true)
            ->selectRaw('examen_id, COUNT(*) AS n')->groupBy('examen_id')->pluck('n', 'examen_id');
        $noHabilitados = DB::table('habilitaciones')->whereIn('examen_id', $ids)->where('habilitado', false)
            ->selectRaw('examen_id, COUNT(*) AS n')->groupBy('examen_id')->pluck('n', 'examen_id');
        $ingresados = DB::table('ingresos')->join('habilitaciones', 'habilitaciones.id', '=', 'ingresos.habilitacion_id')
            ->whereIn('habilitaciones.examen_id', $ids)
            ->selectRaw('habilitaciones.examen_id AS examen_id, COUNT(*) AS n')->groupBy('habilitaciones.examen_id')
            ->pluck('n', 'examen_id');

        $totales = ['inscritos' => 0, 'habilitados' => 0, 'no_habilitados' => 0, 'ingresados' => 0, 'ausentes' => 0];
        $pendientes = [];
        $filas = $examenes->map(function (Examen $e) use ($inscritos, $habilitados, $noHabilitados, $ingresados, &$totales, &$pendientes) {
            $finalizado = $e->estado_actual === 'finalizado';
            $fila = [
                'id' => $e->id,
                'asignatura' => $e->materia?->nombre,
                'fecha' => $e->fecha?->format('d/m/Y'),
                'hora' => substr((string) $e->hora_inicio, 0, 5),
                'ambientes' => Formato::ambientes($e),
                'estado' => $e->estado_actual,
                'inscritos' => (int) ($inscritos[$e->id] ?? 0),
                'habilitados' => (int) ($habilitados[$e->id] ?? 0),
                'no_habilitados' => (int) ($noHabilitados[$e->id] ?? 0),
                'ingresados' => (int) ($ingresados[$e->id] ?? 0),
            ];
            // Los ausentes se conocen cuando el examen finaliza.
            $fila['ausentes'] = $finalizado ? max(0, $fila['habilitados'] - $fila['ingresados']) : null;
            if (! $finalizado) {
                $pendientes[] = $fila['asignatura'];
            }
            foreach (['inscritos', 'habilitados', 'no_habilitados', 'ingresados'] as $c) {
                $totales[$c] += $fila[$c];
            }
            $totales['ausentes'] += $fila['ausentes'] ?? 0;

            return $fila;
        })->values();

        Historial::registrar('Generar reporte', 'Reportes', 'Reporte de estudiantes registrados por examen'
            .($desde || $hasta ? ' ('.($desde ? Carbon::parse($desde)->format('d/m/Y') : '…').' – '.($hasta ? Carbon::parse($hasta)->format('d/m/Y') : '…').')' : ''));

        return response()->json([
            'filas' => $filas,
            'totales' => $totales,
            'pendientes' => array_values(array_unique($pendientes)),
            'generado' => Formato::generado($request->user()),
        ]);
    }
}
