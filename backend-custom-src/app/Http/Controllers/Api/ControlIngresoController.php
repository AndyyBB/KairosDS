<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\RegistrarIngresoRequest;
use App\Http\Requests\VerificarIdentidadRequest;
use App\Models\Ambiente;
use App\Models\Estudiante;
use App\Models\Examen;
use App\Models\Expulsion;
use App\Models\Habilitacion;
use App\Support\BuscarEstudiante;
use App\Models\Incidencia;
use App\Models\TipoIncidencia;
use App\Models\Ingreso;
use App\Models\InscripcionExamen;
use App\Models\IntentoIngreso;
use App\Models\MetodoVerificacion;
use App\Support\Historial;
use App\Support\Evidencias;
use App\Support\Riesgo;
use Carbon\Carbon;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Http\Request;

// Sprint 2: HU-10 (verificacion de identidad), HU-11 (validacion de habilitacion),
// HU-12 (registro de ingreso), HU-13 (ingreso unico) y HU-26 (intentos no correspondientes).
class ControlIngresoController extends Controller
{
    private const TZ = 'America/La_Paz';

    // Presentacion final: el personal de control solo controla los examenes que le asignaron.
    public const SIN_CONTROL = 'Este examen no está asignado a tu cuenta. Solo el personal de control de ingreso asignado al examen o un administrador pueden hacer su control de ingreso.';

    // Respuesta 403 si el usuario no puede hacer el control de ingreso de este examen.
    public static function sinPermisoControl(Request $request, ?Examen $examen)
    {
        if ($examen && ! $examen->puedeControlar($request->user())) {
            return response()->json(['message' => self::SIN_CONTROL], 403);
        }

        return null;
    }

    private const METODOS = [
        'codigo' => 'codigo_universitario',
        'documento' => 'documento_identidad',
        'qr' => 'codigo_qr',
    ];

    // HU-10 (1): examenes programados para la fecha actual.
    // Con ?con_ingresos=1 (pantallas "Editar ingreso" y "Eliminar ingreso") se devuelven los
    // examenes de cualquier fecha que tienen al menos un ingreso registrado.
    public function examenes(Request $request)
    {
        if ($request->boolean('con_ingresos')) {
            return Examen::with(['materia', 'ambiente', 'ambientes'])
                ->controlablesPor($request->user())
                ->whereHas('habilitaciones', fn ($q) => $q->whereIn(
                    'habilitaciones.id',
                    Ingreso::query()->select('habilitacion_id')
                ))
                ->orderByDesc('fecha')
                ->orderByDesc('hora_inicio')
                ->limit(200)
                ->get()
                ->map(fn (Examen $e) => $this->resumenExamen($e))
                ->values();
        }

        $ahora = Carbon::now(self::TZ);

        return Examen::with(['materia', 'ambiente', 'ambientes'])
            // Solo los examenes asignados a este usuario (el administrador ve todos).
            ->controlablesPor($request->user())
            ->whereDate('fecha', $ahora->toDateString())
            ->where('estado', '!=', 'cancelado')
            ->orderBy('hora_inicio')
            ->orderBy('id')
            ->get()
            // Prueba con la licenciada: los examenes que ya terminaron no aparecen en Control de
            // ingreso. Terminan a la hora de inicio real + duracion (o programada si no se inicio).
            ->filter(fn (Examen $e) => $e->finEfectivo()->greaterThan($ahora))
            ->map(fn (Examen $e) => $this->resumenExamen($e))
            ->values();
    }

    // HU-10 + HU-11 + HU-26: verifica la identidad, valida la habilitacion y,
    // si el estudiante no corresponde al examen, registra el intento.
    public function verificar(VerificarIdentidadRequest $request)
    {
        $data = $request->validated();
        $examen = Examen::with(['materia', 'ambiente', 'ambientes'])->findOrFail($data['examen_id']);
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }
        // Prueba con la licenciada: terminado el examen ya no se verifica ni registra ingresos.
        if ($terminado = $this->respuestaTerminado($examen)) {
            return $terminado;
        }
        $metodo = $data['metodo'];

        // "Datos del estudiante": se prueba como codigo universitario y luego como documento.
        if ($metodo === 'datos') {
            $estudiante = $this->buscarEstudiante('codigo', str_replace(' ', '', $data['valor']));
            if ($estudiante) {
                $metodo = 'codigo';
            } elseif ($estudiante = $this->buscarEstudiante('documento', $data['valor'])) {
                $metodo = 'documento';
            }
        } else {
            $estudiante = $this->buscarEstudiante($metodo, $data['valor']);
        }

        if (! $estudiante) {
            // Sprint 4 (observacion 9): el intento con un codigo o documento que no pertenece a
            // ningun estudiante (o con un QR no valido) queda en la central de riesgos.
            $intento = $this->registrarIntento(
                $request,
                $examen,
                null,
                $metodo === 'qr' ? 'Código QR no válido' : 'No registrado en el sistema',
                $data['valor']
            );

            return response()->json([
                'message' => $metodo === 'qr' ? 'Código QR no válido.' : 'Estudiante no encontrado.',
                'riesgo' => $this->datosRiesgo($intento),
                'mensaje_riesgo' => 'Intento registrado en la central de riesgos.',
            ], 404);
        }

        $estudiante->load(['carrera', 'carreras']);

        [$estado, $habilitacion] = $this->estadoDeHabilitacion($examen, $estudiante);

        $motivo = null;
        $mensajeEstado = null;
        if ($estado === 'no_inscrito') {
            $mensajeEstado = 'El estudiante no está inscrito en este examen.';
        } elseif ($estado === 'no_habilitado') {
            $motivo = $habilitacion?->observacion
                ?: 'El estudiante no tiene una habilitación registrada para este examen.';
        }

        // HU-26: intento de ingreso a un examen que no le corresponde.
        $intentoRegistrado = false;
        $intento = null;
        if ($estado !== 'habilitado') {
            $intento = $this->registrarIntento(
                $request,
                $examen,
                $estudiante,
                $estado === 'no_inscrito' ? 'No inscrito en el examen' : 'No habilitado'
            );
            $intentoRegistrado = true;
        }

        // HU-13: ingreso previo del estudiante en este examen.
        $ingresoPrevio = null;
        $expulsion = null;
        $situacion = null;
        $duplicado = null;
        if ($estado === 'habilitado' && $habilitacion) {
            $existente = Ingreso::with(['usuario', 'ambiente'])->where('habilitacion_id', $habilitacion->id)->first();
            if ($existente) {
                $ingresoPrevio = $this->datosIngresoPrevio($existente);

                // Presentacion final (observacion de la licenciada): volver a verificar a un
                // estudiante que ya ingreso (o que fue expulsado del examen) es un intento que
                // queda en la central de riesgos, y se puede registrar su incidencia ahora.
                $exp = Expulsion::with('usuario')->where('ingreso_id', $existente->id)->latest('fecha_hora')->first();
                if ($exp) {
                    $fechaExp = Carbon::parse($exp->fecha_hora)->setTimezone(self::TZ);
                    $expulsion = [
                        'fecha' => $fechaExp->format('d/m/Y'),
                        'hora' => $fechaExp->format('H:i:s'),
                        'motivo' => $exp->motivo,
                        'registrado_por' => $exp->usuario?->nombre_completo,
                        'mensaje' => 'El estudiante fue expulsado de este examen a las '.$fechaExp->format('H:i:s').'. No puede volver a ingresar.',
                    ];
                }
                // Presentacion final: si no fue expulsado pero tiene una situacion excepcional
                // registrada en este examen (HU-25, por ejemplo un malestar), se muestra esa
                // situacion y el intento queda con ese motivo.
                $sit = $exp ? null : $this->situacionDe($examen->id, $estudiante->id);
                if ($sit) {
                    $situacion = $this->datosSituacion($sit);
                }

                $motivoIntento = $exp ? Riesgo::EXPULSADO : ($sit ? Riesgo::SITUACION_EXCEPCIONAL : Riesgo::INGRESO_REPETIDO);
                $intento = $this->registrarIntento($request, $examen, $estudiante, $motivoIntento);
                $intentoRegistrado = true;
            }
        }

        // Presentacion final: un estudiante con una situacion excepcional registrada en este
        // examen (HU-25) no puede registrar su ingreso; el intento queda en la central de riesgos.
        if ($estado === 'habilitado' && ! $ingresoPrevio) {
            $sit = $this->situacionDe($examen->id, $estudiante->id);
            if ($sit) {
                $situacion = $this->datosSituacion($sit, false);
                $intento = $this->registrarIntento($request, $examen, $estudiante, Riesgo::SITUACION_EXCEPCIONAL);
                $intentoRegistrado = true;
            }
        }

        // Presentacion final: un estudiante marcado como DUPLICADO al importar la lista de este
        // examen desde Excel no puede registrar su ingreso; el intento queda en la central de riesgos.
        if ($estado === 'habilitado' && ! $ingresoPrevio && ! $situacion) {
            $dup = $this->duplicadoDe($examen->id, $estudiante->id);
            if ($dup) {
                $duplicado = $this->datosDuplicado($dup);
                $intento = $this->registrarIntento($request, $examen, $estudiante, Riesgo::DUPLICADO_IMPORTACION);
                $intentoRegistrado = true;
            }
        }

        // Ventana de ingreso: con el ingreso cerrado, o si llego despues de la hora de inicio a
        // un examen que no acepta tardios, no puede ingresar (queda en la central de riesgos).
        // Si se aceptan tardios, se avisa que entrara como tardio.
        $bloqueoIngreso = null;
        $tardio = null;
        if ($estado === 'habilitado' && ! $ingresoPrevio && ! $situacion && ! $duplicado) {
            $bloqueoIngreso = $this->bloqueoVentana($examen);
            if ($bloqueoIngreso) {
                $intento = $this->registrarIntento($request, $examen, $estudiante, $bloqueoIngreso['motivo']);
                $intentoRegistrado = true;
            } elseif (($minutos = $this->minutosTarde($examen)) !== null) {
                $tardio = ['minutos' => $minutos, 'inicio' => $this->inicioReal($examen)?->format('H:i')];
            }
        }

        // Sprint 4 (observacion 8): el estudiante ya esta rindiendo otro examen en un horario
        // que se cruza con este (y no registro su salida).
        $otroExamen = null;
        if ($estado === 'habilitado' && ! $ingresoPrevio && ! $situacion && ! $duplicado && ! $bloqueoIngreso) {
            $otro = $this->ingresoEnOtroExamen($examen, $estudiante);
            $otroExamen = $otro ? $this->datosOtroExamen($otro) : null;
            // Sprint 4 (observacion 9): tambien queda en la central de riesgos.
            if ($otroExamen) {
                $intento = $this->registrarIntento($request, $examen, $estudiante, 'Ya está rindiendo otro examen');
                $intentoRegistrado = true;
            }
        }

        return response()->json([
            'message' => 'Identidad verificada.',
            'estudiante' => $this->datosEstudiante($estudiante),
            'estado' => $estado,
            'motivo' => $motivo,
            'mensaje_estado' => $mensajeEstado,
            'examen' => $this->resumenExamen($examen),
            'ingreso_previo' => $ingresoPrevio,
            'expulsion' => $expulsion,
            'situacion' => $situacion,
            'duplicado' => $duplicado,
            'otro_examen' => $otroExamen,
            'bloqueo_ingreso' => $bloqueoIngreso,
            'tardio' => $tardio,
            // Metodo con el que se encontro al estudiante (con "Datos del estudiante").
            'metodo_usado' => $metodo === 'datos' ? 'codigo' : $metodo,
            'ventana' => $this->ventana($examen),
            'intento_registrado' => $intentoRegistrado,
            'mensaje_intento' => $intentoRegistrado ? 'Intento de ingreso no correspondiente registrado en la central de riesgos.' : null,
            'riesgo' => $intento ? $this->datosRiesgo($intento) : null,
        ]);
    }

    // HU-12 + HU-13: registra el ingreso (uno solo por estudiante y examen).
    public function registrarIngreso(RegistrarIngresoRequest $request)
    {
        $data = $request->validated();
        $examen = Examen::with(['materia', 'ambiente', 'ambientes'])->findOrFail($data['examen_id']);
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }
        if ($terminado = $this->respuestaTerminado($examen)) {
            return $terminado;
        }
        $estudiante = Estudiante::where('activo', true)->find($data['estudiante_id']);

        if (! $estudiante) {
            return response()->json(['message' => 'Estudiante no encontrado.'], 404);
        }

        [$estado, $habilitacion] = $this->estadoDeHabilitacion($examen, $estudiante);

        // HU-12 (1): solo los estudiantes habilitados pueden registrar su ingreso.
        if ($estado !== 'habilitado') {
            return response()->json([
                'message' => $estado === 'no_inscrito'
                    ? 'El estudiante no está inscrito en este examen.'
                    : 'El estudiante no está habilitado para este examen.',
            ], 422);
        }

        // HU-13 (1): comprobar si ya tiene un ingreso en este examen.
        $existente = Ingreso::with('usuario')->where('habilitacion_id', $habilitacion->id)->first();
        if ($existente) {
            return $this->respuestaDuplicado($existente);
        }

        // Presentacion final: con una situacion excepcional registrada no se registra el ingreso.
        $sit = $this->situacionDe($examen->id, $estudiante->id);
        if ($sit) {
            $d = $this->datosSituacion($sit, false);

            return response()->json(['message' => $d['mensaje'], 'situacion' => $d], 422);
        }

        // Presentacion final: un duplicado de la importacion de este examen no registra su ingreso.
        $dup = $this->duplicadoDe($examen->id, $estudiante->id);
        if ($dup) {
            $d = $this->datosDuplicado($dup);

            return response()->json(['message' => $d['mensaje'], 'duplicado' => $d], 422);
        }

        // Ventana de ingreso: ingreso cerrado o tardio en un examen que no acepta tardios.
        if ($bloqueo = $this->bloqueoVentana($examen)) {
            return response()->json([
                'message' => $bloqueo['mensaje'],
                'bloqueo_ingreso' => $bloqueo,
                'ventana' => $this->ventana($examen),
            ], 422);
        }
        $minutosTarde = $this->minutosTarde($examen);

        // Sprint 4 (observacion 8): no puede ingresar si ya esta rindiendo otro examen, salvo
        // que se registre su salida de ese examen con una observacion.
        $otro = $this->ingresoEnOtroExamen($examen, $estudiante);
        $observacion = null;
        if ($otro && ! ($data['registrar_salida'] ?? false)) {
            $d = $this->datosOtroExamen($otro);

            return response()->json([
                'message' => $d['mensaje'],
                'otro_examen' => $d,
            ], 409);
        }

        $metodoId = MetodoVerificacion::where('codigo', self::METODOS[$data['metodo']])->value('id')
            ?? MetodoVerificacion::orderBy('id')->value('id');

        try {
            if ($otro) {
                // Salida del otro examen: fecha y hora del servidor, observacion y usuario.
                $observacion = trim($data['observacion']);
                $d = $this->datosOtroExamen($otro);
                $otro->update([
                    'fecha_hora_salida' => Carbon::now(),
                    'observacion_salida' => $observacion,
                    'salida_registrada_por' => $request->user()->id,
                ]);
                Historial::registrar(
                    'Registrar salida',
                    'Control de ingreso',
                    "Salida de {$estudiante->codigo_universitario} del examen {$d['asignatura']} ({$d['fecha']} {$d['hora']}) "
                        ."para ingresar a {$examen->materia?->nombre}: {$observacion}",
                    $otro
                );
                $observacion = "Salió del examen {$d['asignatura']} ({$d['hora']}) para ingresar a este examen: {$observacion}";
            }

            // HU-12 (2, 3, 4): fecha y hora del servidor, usuario responsable y ambiente del examen.
            // El ingreso y, si es tardio, su registro en la central de riesgos con la incidencia
            // se guardan juntos (o no se guarda ninguno).
            $ingreso = DB::transaction(function () use ($habilitacion, $examen, $metodoId, $request, $observacion, $minutosTarde, $estudiante) {
                $nuevo = Ingreso::create([
                    'habilitacion_id' => $habilitacion->id,
                    'ambiente_id' => $examen->ambiente_id,
                    'metodo_verificacion_id' => $metodoId,
                    'fecha_hora_ingreso' => Carbon::now(),
                    'ambiente_correcto' => true,
                    'usuario_id' => $request->user()->id,
                    'observacion' => $observacion,
                    'minutos_tarde' => $minutosTarde,
                ]);
                // Tardio: queda en la central de riesgos con su incidencia "Ingreso tardio".
                if ($minutosTarde !== null) {
                    $this->registrarTardio($request, $examen, $estudiante, $minutosTarde);
                }

                return $nuevo;
            });
        } catch (QueryException $e) {
            // HU-13 (6): si dos usuarios registran a la vez, la restriccion unica de la
            // base de datos deja un solo registro y el segundo recibe el aviso de duplicado.
            if (($e->errorInfo[0] ?? $e->getCode()) == '23505') {
                $existente = Ingreso::with('usuario')->where('habilitacion_id', $habilitacion->id)->first();
                if ($existente) {
                    return $this->respuestaDuplicado($existente);
                }
            }
            throw $e;
        }

        $ingreso->load('usuario');
        $hora = $this->hora($ingreso->fecha_hora_ingreso);

        return response()->json([
            'message' => $minutosTarde !== null
                ? "Ingreso tardío registrado a las {$hora} ({$minutosTarde} min después del inicio). Quedó la incidencia en la central de riesgos."
                : "Ingreso registrado con éxito a las {$hora}.",
            'ingreso' => [
                'id' => $ingreso->id,
                'hora' => $hora,
                'minutos_tarde' => $minutosTarde,
                'fecha_hora' => $ingreso->fecha_hora_ingreso,
                'registrado_por' => $ingreso->usuario?->nombre_completo,
            ],
            'resumen' => $this->resumenIngresos($examen),
        ], 201);
    }

    // HU-12 (6, 7, 8): ultimos ingresos y contador "XX ingresados / XX habilitados".
    public function ingresos(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }

        return response()->json($this->resumenIngresos($examen));
    }

    // HU-26 (8): intentos registrados del examen seleccionado.
    public function intentos(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }

        $intentos = IntentoIngreso::with(['estudiante', 'usuario'])
            ->where('examen_id', $examen->id)
            ->orderByDesc('fecha_hora')
            ->orderByDesc('id')
            ->limit(500)
            ->get()
            ->map(function (IntentoIngreso $i) {
                $fecha = Carbon::parse($i->fecha_hora)->setTimezone(self::TZ);

                return [
                    'id' => $i->id,
                    'fecha' => $fecha->format('d/m/Y'),
                    'hora' => $fecha->format('H:i:s'),
                    'codigo' => $i->codigo_ingresado,
                    'nombre' => $i->estudiante?->nombre_completo,
                    'motivo' => $i->motivo_rechazo,
                    'registrado_por' => $i->usuario?->nombre_completo,
                ];
            })
            ->values();

        return response()->json($intentos);
    }

    // Ambientes disponibles para corregir el ambiente de un ingreso.
    public function ambientes()
    {
        return Ambiente::where('activo', true)->orderBy('nombre')->get(['id', 'nombre']);
    }

    // Sprint 4 (observaciones 19 y 20): los ingresos registrados no se modifican ni se eliminan.
    public function ingresoInmutable()
    {
        return response()->json(['message' => 'Los ingresos registrados no se pueden modificar ni eliminar.'], 403);
    }

    // ---------------- Sprint 4 (observacion 9): CENTRAL DE RIESGOS ----------------

    // Tipos de incidencia que se pueden registrar desde la central de riesgos.
    public const TIPOS_RIESGO = [
        'INTENTO_INDEBIDO' => 'Intento de ingreso indebido',
        'SUPLANTACION' => 'Sospecha de suplantación de identidad',
        'IDENTIFICACION' => 'Problema de identificación',
        'NO_HABILITADO' => 'Estudiante no habilitado',
        'INGRESO_REPETIDO' => 'Intento de ingreso repetido',
        'DUPLICADO' => 'Estudiante duplicado en la importación',
        // Presentacion final: tipos de situacion excepcional (HU-25) tambien disponibles aqui.
        'PROBLEMA_SALUD' => 'Malestar o emergencia de salud',
        'CAMBIO_AMBIENTE' => 'Cambio de ambiente',
        'EXPULSADO' => 'Intento de ingreso de un estudiante expulsado',
        'INGRESO_TARDIO' => 'Ingreso tardío',
        'OTRA' => 'Otra situación',
    ];

    // Intentos de ingreso indebido del examen (central de riesgos), del mas reciente al mas antiguo.
    public function riesgos(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }

        $intentos = IntentoIngreso::with(['estudiante', 'usuario', 'incidencia.tipoIncidencia'])
            ->where('examen_id', $examen->id)
            ->orderByDesc('fecha_hora')
            ->orderByDesc('id')
            ->limit(500)
            ->get();

        // Antecedentes: cuantas veces se registro el mismo codigo o documento (en cualquier examen).
        $antecedentes = IntentoIngreso::whereIn('codigo_ingresado', $intentos->pluck('codigo_ingresado')->unique())
            ->selectRaw('codigo_ingresado, count(*) AS total')
            ->groupBy('codigo_ingresado')
            ->pluck('total', 'codigo_ingresado');

        return response()->json([
            'riesgos' => $intentos->map(fn (IntentoIngreso $i) => $this->datosRiesgo($i, (int) ($antecedentes[$i->codigo_ingresado] ?? 1)))->values(),
            'tipos' => $this->tiposRiesgo(),
        ]);
    }

    public function tiposRiesgo(): array
    {
        $tipos = TipoIncidencia::whereIn('codigo', array_keys(self::TIPOS_RIESGO))->get()->keyBy('codigo');

        return collect(self::TIPOS_RIESGO)
            ->filter(fn ($_, $codigo) => $tipos->has($codigo))
            ->map(fn ($nombre, $codigo) => ['id' => $tipos[$codigo]->id, 'codigo' => $codigo, 'nombre' => $nombre])
            ->values()
            ->all();
    }

    // Registra, en ese mismo momento, la incidencia de un intento de la central de riesgos.
    public function registrarIncidenciaRiesgo(Request $request, IntentoIngreso $intento)
    {
        if ($sinPermiso = self::sinPermisoControl($request, Examen::find($intento->examen_id))) {
            return $sinPermiso;
        }

        // Presentacion final: si el intento es de un estudiante con una situacion excepcional
        // registrada, el tipo de la incidencia es el de esa situacion y no se puede cambiar.
        $situacion = $intento->motivo_rechazo === Riesgo::SITUACION_EXCEPCIONAL && $intento->estudiante_id
            ? $this->situacionDe($intento->examen_id, $intento->estudiante_id, $intento->fecha_hora)
            : null;
        // Tampoco se escribe otra descripcion: se usa la de la situacion excepcional registrada.
        if ($situacion) {
            $request->merge([
                'tipo_incidencia_id' => $situacion->tipo_incidencia_id,
                'descripcion' => Riesgo::limpiarDescripcion($situacion->descripcion) ?: 'Situación excepcional registrada.',
            ]);
        }

        $tiposValidos = collect($this->tiposRiesgo())->pluck('id')->push($situacion?->tipo_incidencia_id)->filter()->all();
        $data = $request->validate([
            'tipo_incidencia_id' => ['required', 'integer', \Illuminate\Validation\Rule::in($tiposValidos)],
            'descripcion' => ['bail', 'required', 'string', 'max:500'],
        ], [
            'tipo_incidencia_id.required' => 'El campo Tipo de incidencia es obligatorio.',
            'tipo_incidencia_id.in' => 'El campo Tipo de incidencia es obligatorio.',
            'descripcion.required' => 'El campo Descripción es obligatorio.',
            'descripcion.max' => 'La descripción tiene un límite de 500 caracteres.',
        ]);

        if (Incidencia::where('intento_id', $intento->id)->exists()) {
            return response()->json(['message' => 'Este intento ya tiene una incidencia registrada.'], 409);
        }
        // Observacion de la licenciada: evidencias (fotos o PDF) de la incidencia.
        $evidencias = Evidencias::leer($request);

        $incidencia = DB::transaction(function () use ($intento, $data, $request, $evidencias) {
            $incidencia = Incidencia::create([
                'examen_id' => $intento->examen_id,
                'estudiante_id' => $intento->estudiante_id,
                'tipo_incidencia_id' => $data['tipo_incidencia_id'],
                // Presentacion final: se guarda solo la descripcion escrita (sin "(Intento: ...)").
                'descripcion' => trim($data['descripcion']),
                'fecha_hora' => Carbon::now(),
                'usuario_id' => $request->user()->id,
                'intento_id' => $intento->id,
            ]);
            Evidencias::guardar($incidencia, $evidencias, $request->user()->id);

            return $incidencia;
        });

        $hora = $this->hora($incidencia->fecha_hora);

        return response()->json([
            'message' => "Incidencia registrada con éxito a las {$hora}.",
            'riesgo' => $this->datosRiesgo($intento->fresh(['estudiante', 'usuario', 'incidencia.tipoIncidencia'])),
        ], 201);
    }

    private function datosRiesgo(IntentoIngreso $i, ?int $antecedentes = null): array
    {
        $sit = $i->motivo_rechazo === Riesgo::SITUACION_EXCEPCIONAL && $i->estudiante_id
            ? $this->situacionDe($i->examen_id, $i->estudiante_id, $i->fecha_hora)
            : null;
        $tipoFijo = $sit ? [
            'id' => $sit->tipo_incidencia_id,
            'codigo' => $sit->tipoIncidencia?->codigo,
            'nombre' => IncidenciaController::TIPOS_SITUACION[$sit->tipoIncidencia?->codigo] ?? $sit->tipoIncidencia?->descripcion,
        ] : null;

        $i->loadMissing(['estudiante', 'usuario', 'incidencia.tipoIncidencia']);
        $fecha = Carbon::parse($i->fecha_hora)->setTimezone(self::TZ);
        $antecedentes ??= IntentoIngreso::where('codigo_ingresado', $i->codigo_ingresado)->count();

        return [
            'id' => $i->id,
            'fecha' => $fecha->format('d/m/Y'),
            'hora' => $fecha->format('H:i:s'),
            'codigo' => $i->codigo_ingresado,
            'nombre' => $i->estudiante?->nombre_completo,
            'registrado' => (bool) $i->estudiante_id,
            'motivo' => $i->motivo_rechazo,
            // Presentacion final: nivel y tipo de incidencia sugerido segun el motivo (App\Support\Riesgo).
            'nivel' => Riesgo::nivel($i->motivo_rechazo),
            'tipo_sugerido' => $tipoFijo['codigo'] ?? Riesgo::tipoSugerido($i->motivo_rechazo, (bool) $i->estudiante_id),
            // Con una situacion excepcional registrada, el tipo de la incidencia no se cambia.
            'tipo_fijo' => $tipoFijo,
            'antecedentes' => $antecedentes,
            'registrado_por' => $i->usuario?->nombre_completo,
            'incidencia' => $i->incidencia ? [
                'id' => $i->incidencia->id,
                'tipo' => self::TIPOS_RIESGO[$i->incidencia->tipoIncidencia?->codigo] ?? $i->incidencia->tipoIncidencia?->descripcion,
                'hora' => $this->hora($i->incidencia->fecha_hora),
                'descripcion' => Riesgo::limpiarDescripcion($i->incidencia->descripcion),
                'evidencias' => Evidencias::datos($i->incidencia),
            ] : null,
        ];
    }

    // Presentacion final: registro de la importacion desde Excel en el que el estudiante quedo
    // como DUPLICADO para este examen (el primero, que tiene la incidencia de la importacion).
    private function duplicadoDe(int $examenId, int $estudianteId): ?IntentoIngreso
    {
        return IntentoIngreso::with(['usuario', 'incidencia'])
            ->where('examen_id', $examenId)
            ->where('estudiante_id', $estudianteId)
            ->where('motivo_rechazo', Riesgo::DUPLICADO_IMPORTACION)
            ->whereHas('incidencia')
            ->orderBy('fecha_hora')
            ->first();
    }

    private function datosDuplicado(IntentoIngreso $dup): array
    {
        $fecha = Carbon::parse($dup->fecha_hora)->setTimezone(self::TZ);

        return [
            'fecha' => $fecha->format('d/m/Y'),
            'hora' => $fecha->format('H:i:s'),
            'registrado_por' => $dup->usuario?->nombre_completo,
            'detalle' => Riesgo::limpiarDescripcion($dup->incidencia?->descripcion),
            'mensaje' => 'No se puede registrar el ingreso: el estudiante quedó como DUPLICADO al importar la lista de este examen ('
                .$fecha->format('d/m/Y H:i:s').').',
        ];
    }

    // Datos de una situacion excepcional para la pantalla. Sin ingreso previo, el mensaje
    // indica que no se puede registrar el ingreso.
    private function datosSituacion(Incidencia $sit, bool $yaIngreso = true): array
    {
        $fecha = Carbon::parse($sit->fecha_hora)->setTimezone(self::TZ);
        $tipo = IncidenciaController::TIPOS_SITUACION[$sit->tipoIncidencia?->codigo] ?? $sit->tipoIncidencia?->descripcion;

        return [
            'tipo' => $tipo,
            'tipo_id' => $sit->tipo_incidencia_id,
            'codigo' => $sit->tipoIncidencia?->codigo,
            'descripcion' => Riesgo::limpiarDescripcion($sit->descripcion),
            'fecha' => $fecha->format('d/m/Y'),
            'hora' => $fecha->format('H:i:s'),
            'registrado_por' => $sit->usuario?->nombre_completo,
            'ambiente_destino' => $sit->ambienteDestino?->nombre,
            'bloquea_ingreso' => ! $yaIngreso,
            'mensaje' => $yaIngreso
                ? "El estudiante tiene una situación excepcional registrada en este examen: {$tipo} (".$fecha->format('H:i:s').').'
                : "No se puede registrar el ingreso: el estudiante tiene una situación excepcional registrada en este examen ({$tipo}, ".$fecha->format('H:i:s').').',
        ];
    }

    // Presentacion final: ultima situacion excepcional (HU-25) registrada para el estudiante en
    // el examen (hasta una fecha, si se indica). Son las incidencias de los tipos de situacion
    // registradas en "Registrar situación excepcional": sin intento o con el intento automatico
    // "Situación excepcional" de la central de riesgos.
    private function situacionDe(int $examenId, int $estudianteId, $hasta = null): ?Incidencia
    {
        return Incidencia::with(['tipoIncidencia', 'usuario', 'ambienteDestino'])
            ->where('examen_id', $examenId)
            ->where('estudiante_id', $estudianteId)
            ->whereHas('tipoIncidencia', fn ($q) => $q->whereIn('codigo', array_keys(IncidenciaController::TIPOS_SITUACION)))
            ->where(fn ($q) => $q->whereNull('intento_id')->orWhereIn(
                'intento_id',
                IntentoIngreso::query()->select('id')->where('motivo_rechazo', Riesgo::SITUACION_REGISTRADA)
            ))
            ->when($hasta, fn ($q) => $q->where('fecha_hora', '<=', $hasta))
            ->latest('fecha_hora')
            ->latest('id')
            ->first();
    }

    // HU-26 (9): los intentos registrados no se pueden modificar ni eliminar.
    public function intentoInmutable()
    {
        return response()->json(['message' => 'Los intentos registrados no se pueden modificar ni eliminar.'], 403);
    }

    // ---------------------------------------------------------------------

    private function buscarEstudiante(string $metodo, string $valor): ?Estudiante
    {
        $query = Estudiante::query()->where('activo', true);

        if ($metodo === 'documento') {
            $normalizado = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $valor));
            $columna = "regexp_replace(upper(documento_identidad), '[^A-Z0-9]', '', 'g')";

            // Coincidencia exacta ("5901346CB" o "5901346 CB"); si solo se escribe el
            // numero ("5901346") tambien se encuentra el documento con su complemento
            // de expedicion de 1 a 3 letras ("5901346 CB").
            $exacto = (clone $query)->whereRaw("$columna = ?", [$normalizado])->first();
            if ($exacto || ! ctype_digit($normalizado)) {
                return $exacto;
            }

            return $query
                ->whereRaw("$columna ~ ?", ['^'.$normalizado.'[A-Z]{1,3}$'])
                ->orderBy('id')
                ->first();
        }

        // El codigo universitario (tambien el contenido del QR) no distingue mayusculas.
        return $query->whereRaw('upper(codigo_universitario) = ?', [strtoupper($valor)])->first();
    }

    // Devuelve [estado, habilitacion]: habilitado | no_habilitado | no_inscrito.
    private function estadoDeHabilitacion(Examen $examen, Estudiante $estudiante): array
    {
        $inscrito = InscripcionExamen::where('estudiante_id', $estudiante->id)
            ->where('examen_id', $examen->id)
            ->exists();

        if (! $inscrito) {
            return ['no_inscrito', null];
        }

        $habilitacion = Habilitacion::where('estudiante_id', $estudiante->id)
            ->where('examen_id', $examen->id)
            ->first();

        if ($habilitacion && $habilitacion->habilitado) {
            return ['habilitado', $habilitacion];
        }

        return ['no_habilitado', $habilitacion];
    }

    // HU-26 + Sprint 4 (central de riesgos): registra el intento de ingreso indebido. El
    // estudiante puede no existir (codigo o documento no registrado, QR no valido): se guarda
    // lo que se ingreso. Devuelve el intento (o el mismo intento si se repite en pocos segundos).
    private function registrarIntento(Request $request, Examen $examen, ?Estudiante $estudiante, string $motivo, ?string $valor = null): IntentoIngreso
    {
        $codigo = mb_substr(trim($estudiante?->codigo_universitario ?? (string) $valor), 0, 30);

        // Evita duplicar el intento si se repite la misma verificacion en pocos segundos.
        $reciente = IntentoIngreso::where('examen_id', $examen->id)
            ->where('codigo_ingresado', $codigo)
            ->where('usuario_id', $request->user()->id)
            ->where('motivo_rechazo', $motivo)
            ->where('fecha_hora', '>=', Carbon::now()->subSeconds(5))
            ->latest('id')
            ->first();

        if ($reciente) {
            return $reciente;
        }

        return IntentoIngreso::create([
            'examen_id' => $examen->id,
            'estudiante_id' => $estudiante?->id,
            'codigo_ingresado' => $codigo,
            'motivo_rechazo' => $motivo,
            'fecha_hora' => Carbon::now(),
            'usuario_id' => $request->user()->id,
        ]);
    }

    private function respuestaDuplicado(Ingreso $existente)
    {
        $datos = $this->datosIngresoPrevio($existente);

        return response()->json([
            'message' => $datos['mensaje'],
            'ingreso_previo' => $datos,
        ], 409);
    }

    private function datosIngresoPrevio(Ingreso $ingreso): array
    {
        $hora = $this->hora($ingreso->fecha_hora_ingreso);

        return [
            'hora' => $hora,
            'fecha' => Carbon::parse($ingreso->fecha_hora_ingreso)->setTimezone(self::TZ)->format('d/m/Y'),
            'ambiente' => $ingreso->ambiente?->nombre,
            'registrado_por' => $ingreso->usuario?->nombre_completo,
            'mensaje' => "El estudiante ya registró su ingreso a este examen a las {$hora}.",
        ];
    }

    private function hora($fechaHora): string
    {
        return Carbon::parse($fechaHora)->setTimezone(self::TZ)->format('H:i:s');
    }

    private function datosEstudiante(Estudiante $estudiante): array
    {
        $carreras = $estudiante->carreras->pluck('nombre');
        if ($carreras->isEmpty() && $estudiante->carrera) {
            $carreras = collect([$estudiante->carrera->nombre]);
        }

        return [
            'id' => $estudiante->id,
            'nombre_completo' => $estudiante->nombre_completo,
            'codigo_universitario' => $estudiante->codigo_universitario,
            'documento_identidad' => $estudiante->documento_identidad,
            'carrera' => $carreras->implode(', '),
            'correo_institucional' => $estudiante->correo_institucional,
        ];
    }

    private function resumenExamen(Examen $examen): array
    {
        $ambientes = $examen->ambientes->pluck('nombre');
        if ($ambientes->isEmpty() && $examen->ambiente) {
            $ambientes = collect([$examen->ambiente->nombre]);
        }

        return [
            'id' => $examen->id,
            // Tipo de examen (Primer parcial, Examen final...) para distinguir examenes de la
            // misma materia en Control de ingreso.
            'tipo' => $examen->tipo_nombre,
            'asignatura' => $examen->materia?->nombre,
            'fecha' => $examen->fecha?->format('d/m/Y'),
            'hora' => substr((string) $examen->hora_inicio, 0, 5),
            'ambiente' => $ambientes->implode(', '),
            'estado' => $examen->estado_actual,
        ];
    }

    private function resumenIngresos(Examen $examen): array
    {
        $consulta = Ingreso::query()
            ->whereHas('habilitacion', fn ($q) => $q->where('examen_id', $examen->id));

        $ultimos = (clone $consulta)
            ->with(['habilitacion.estudiante.carreras', 'habilitacion.estudiante.carrera', 'usuario', 'ambiente'])
            ->orderByDesc('fecha_hora_ingreso')
            ->orderByDesc('id')
            // Prueba con la licenciada: solo los 5 ultimos (con 10 la pantalla quedaba cargada).
            ->limit(5)
            ->get()
            ->map(fn (Ingreso $i) => $this->filaIngreso($i))
            ->values();

        return [
            'ingresados' => $consulta->count(),
            'habilitados' => Habilitacion::where('examen_id', $examen->id)->where('habilitado', true)->count(),
            'ultimos' => $ultimos,
            // Estado del ingreso (abierto / completo / cerrado), tardios y lapso de ingreso.
            'ventana' => $this->ventana($examen),
        ];
    }

    // Sprint 4 (observacion 8): ingreso del estudiante, sin salida registrada, en OTRO examen
    // (no cancelado) cuyo horario se cruza con el del examen actual.
    private function ingresoEnOtroExamen(Examen $examen, Estudiante $estudiante): ?Ingreso
    {
        $inicio = Carbon::parse($examen->fecha->toDateString().' '.substr((string) $examen->hora_inicio, 0, 8));
        $fin = (clone $inicio)->addMinutes(max((int) $examen->duracion_min, 1));

        return Ingreso::query()
            ->whereNull('fecha_hora_salida')
            ->whereHas('habilitacion', fn ($q) => $q
                ->where('estudiante_id', $estudiante->id)
                ->where('examen_id', '!=', $examen->id)
                ->whereHas('examen', fn ($e) => $e
                    ->where('estado', '!=', 'cancelado')
                    ->whereRaw('(fecha + hora_inicio) < ?::timestamp', [$fin->format('Y-m-d H:i:s')])
                    ->whereRaw('(fecha + hora_inicio + make_interval(mins => GREATEST(COALESCE(duracion_min, 0), 1))) > ?::timestamp', [$inicio->format('Y-m-d H:i:s')])))
            ->with(['habilitacion.examen.materia', 'ambiente'])
            ->orderByDesc('fecha_hora_ingreso')
            ->first();
    }

    private function datosOtroExamen(Ingreso $ingreso): array
    {
        $ex = $ingreso->habilitacion?->examen;
        $asignatura = $ex?->materia?->nombre ?? 'otro examen';
        $hora = substr((string) $ex?->hora_inicio, 0, 5);
        $ingresoHora = $this->hora($ingreso->fecha_hora_ingreso);

        return [
            'ingreso_id' => $ingreso->id,
            'examen_id' => $ex?->id,
            'asignatura' => $asignatura,
            'fecha' => $ex?->fecha ? Carbon::parse($ex->fecha)->format('d/m/Y') : null,
            'hora' => $hora,
            'ambiente' => $ingreso->ambiente?->nombre,
            'hora_ingreso' => $ingresoHora,
            'mensaje' => "El estudiante ya está rindiendo otro examen: {$asignatura} ({$hora}"
                .($ingreso->ambiente?->nombre ? ", {$ingreso->ambiente->nombre}" : '')
                ."), ingresó a las {$ingresoHora}.",
        ];
    }

    // Fila de un ingreso con los datos completos del estudiante.
    private function filaIngreso(Ingreso $i): array
    {
        return [
            'id' => $i->id,
            'hora' => $this->hora($i->fecha_hora_ingreso),
            'fecha' => $i->fecha_hora_ingreso ? Carbon::parse($i->fecha_hora_ingreso)->setTimezone(self::TZ)->format('d/m/Y') : null,
            'codigo' => $i->habilitacion?->estudiante?->codigo_universitario,
            'nombre' => $i->habilitacion?->estudiante?->nombre_completo,
            'documento' => $i->habilitacion?->estudiante?->documento_identidad,
            'carrera' => $i->habilitacion?->estudiante
                ? $this->datosEstudiante($i->habilitacion->estudiante)['carrera']
                : null,
            'correo' => $i->habilitacion?->estudiante?->correo_institucional,
            'ambiente_id' => $i->ambiente_id,
            'ambiente' => $i->ambiente?->nombre,
            'registrado_por' => $i->usuario?->nombre_completo,
            'salida' => $i->fecha_hora_salida ? $this->hora($i->fecha_hora_salida) : null,
            'observacion' => $i->observacion,
            'minutos_tarde' => $i->minutos_tarde,
        ];
    }
    // ---------------------------------------------------------------------------------------
    // Ventana de ingreso: el ingreso esta ABIERTO desde el dia del examen, se COMPLETA solo
    // cuando ingresaron todos los habilitados y se puede CERRAR a mano ("cerrar la puerta").
    // Prueba con la licenciada: el examen empieza cuando se toca "Iniciar examen" (no a la hora
    // programada). Desde ese momento los que llegan entran como tardios (con una incidencia).
    // Para que nadie mas entre se cierra el ingreso. El examen termina a la hora programada
    // (hora de inicio + duracion), aunque se haya iniciado despues.
    // ---------------------------------------------------------------------------------------

    // Cierra el ingreso a mano: nadie mas puede registrar su ingreso hasta que se reabra.
    public function cerrarIngreso(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }
        if ($terminado = $this->respuestaTerminado($examen)) {
            return $terminado;
        }
        if (! $examen->ingreso_cerrado_en) {
            $examen->forceFill(['ingreso_cerrado_en' => Carbon::now(), 'ingreso_cerrado_por' => $request->user()->id])->save();
            Historial::registrar('Cerrar ingreso', 'Control de ingreso',
                'Cerró el ingreso al examen '.$this->nombreExamen($examen).'.', $examen);
        }
        $ventana = $this->ventana($examen->fresh(['materia', 'cerradoPor']));

        return response()->json([
            'message' => "Ingreso cerrado a las {$ventana['cierre']}. Nadie más puede registrar su ingreso a este examen.",
            'ventana' => $ventana,
        ]);
    }

    // Vuelve a abrir el ingreso cerrado a mano.
    public function reabrirIngreso(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }
        if ($terminado = $this->respuestaTerminado($examen)) {
            return $terminado;
        }
        if ($examen->ingreso_cerrado_en) {
            $examen->forceFill(['ingreso_cerrado_en' => null, 'ingreso_cerrado_por' => null])->save();
            Historial::registrar('Reabrir ingreso', 'Control de ingreso',
                'Reabrió el ingreso al examen '.$this->nombreExamen($examen).'.', $examen);
        }

        return response()->json([
            'message' => 'Ingreso reabierto.',
            'ventana' => $this->ventana($examen->fresh(['materia', 'cerradoPor'])),
        ]);
    }

    // Que pasa con los que llegan despues de la hora de inicio: entran como tardios (con una
    // incidencia) o no entran. Se puede cambiar en cualquier momento.
    public function tardios(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }
        $data = $request->validate(['permitir' => ['required', 'boolean']]);
        $permitir = (bool) $data['permitir'];
        if ((bool) $examen->permitir_tardios !== $permitir) {
            $examen->forceFill(['permitir_tardios' => $permitir])->save();
            Historial::registrar('Llegadas tarde', 'Control de ingreso',
                ($permitir ? 'Permitió' : 'No permitió').' el ingreso después de la hora de inicio en el examen '
                    .$this->nombreExamen($examen).'.', $examen);
        }

        return response()->json([
            'message' => $permitir
                ? 'Los que lleguen después de la hora de inicio entrarán como tardíos y quedará una incidencia.'
                : 'Los que lleguen después de la hora de inicio no podrán ingresar.',
            'ventana' => $this->ventana($examen->fresh(['materia', 'cerradoPor'])),
        ]);
    }

    // "Iniciar examen": desde ahora los que lleguen entran como tardios.
    public function iniciarExamen(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }
        if ($terminado = $this->respuestaTerminado($examen)) {
            return $terminado;
        }
        // Recien a la hora programada se puede iniciar.
        $programado = $this->inicioExamen($examen);
        if (! $examen->iniciado_en && Carbon::now()->lt($programado)) {
            return response()->json([
                'message' => 'El examen todavía no puede iniciarse: está programado para las '.$programado->format('H:i').'.',
                'ventana' => $this->ventana($examen),
            ], 422);
        }
        if (! $examen->iniciado_en) {
            $examen->forceFill(['iniciado_en' => Carbon::now(), 'iniciado_por' => $request->user()->id])->save();
            Historial::registrar('Iniciar examen', 'Control de ingreso',
                'Inició el examen '.$this->nombreExamen($examen).'.', $examen);
        }
        $ventana = $this->ventana($examen->fresh(['materia', 'cerradoPor', 'iniciadoPor']));

        return response()->json([
            'message' => "Examen iniciado a las {$ventana['inicio_real']}, termina a las {$ventana['fin']}. Los que lleguen desde ahora entran como tardíos.",
            'ventana' => $ventana,
        ]);
    }

    // "Deshacer inicio" (por si se toco sin querer). Los ingresos tardios ya registrados quedan.
    public function deshacerInicio(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }
        if ($terminado = $this->respuestaTerminado($examen)) {
            return $terminado;
        }
        if ($examen->iniciado_en) {
            $examen->forceFill(['iniciado_en' => null, 'iniciado_por' => null])->save();
            Historial::registrar('Quitar inicio del examen', 'Control de ingreso',
                'Quitó el inicio del examen '.$this->nombreExamen($examen).' (se inició por error).', $examen);
        }

        return response()->json([
            'message' => 'Se quitó el inicio del examen.',
            'ventana' => $this->ventana($examen->fresh(['materia', 'cerradoPor', 'iniciadoPor'])),
        ]);
    }

    // "Terminar examen": el examen se da por terminado ahora (por ejemplo, cuando todos
    // entregaron). Desde ese momento ya no se registran ingresos y los que no entraron quedan
    // como ausentes.
    public function terminarExamen(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }
        if ($terminado = $this->respuestaTerminado($examen)) {
            return $terminado;
        }
        if (! $examen->iniciado_en) {
            return response()->json([
                'message' => 'Primero inicia el examen.',
                'ventana' => $this->ventana($examen),
            ], 422);
        }
        $examen->forceFill(['terminado_en' => Carbon::now(), 'terminado_por' => $request->user()->id])->save();
        Historial::registrar('Terminar examen', 'Control de ingreso',
            'Terminó el examen '.$this->nombreExamen($examen).'.', $examen);
        $ventana = $this->ventana($examen->fresh(['materia', 'cerradoPor', 'iniciadoPor', 'terminadoPor']));

        return response()->json([
            'message' => "Examen terminado a las {$ventana['fin']}. Ya no se registran ingresos.",
            'ventana' => $ventana,
        ]);
    }

    // "Se termino por error": vuelve a quedar en curso, solo si todavia no se cumplio su duracion.
    public function reanudarExamen(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }
        if (! $examen->terminado_en) {
            return response()->json(['message' => 'El examen no fue terminado a mano.', 'ventana' => $this->ventana($examen)], 422);
        }
        if (Carbon::now()->greaterThanOrEqualTo($examen->finPorDuracion())) {
            return response()->json([
                'message' => 'Ya pasó la hora en que el examen terminaba por su duración ('.$examen->finPorDuracion()->format('H:i').'). No se puede reanudar.',
                'ventana' => $this->ventana($examen),
            ], 422);
        }
        $examen->forceFill(['terminado_en' => null, 'terminado_por' => null])->save();
        Historial::registrar('Reanudar examen', 'Control de ingreso',
            'Reanudó el examen '.$this->nombreExamen($examen).' (se terminó por error).', $examen);
        $ventana = $this->ventana($examen->fresh(['materia', 'cerradoPor', 'iniciadoPor', 'terminadoPor']));

        return response()->json([
            'message' => "El examen sigue en curso hasta las {$ventana['fin']}.",
            'ventana' => $ventana,
        ]);
    }

    // "Datos del estudiante" con un NOMBRE: estudiantes cuyo nombre tiene todas las palabras
    // escritas (sin importar mayusculas ni tildes). Primero los habilitados de este examen.
    public function buscarPorNombre(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }
        $data = $request->validate(['q' => ['required', 'string', 'max:80']], [
            'q.required' => 'Escriba el nombre del estudiante.',
        ]);
        $sinTildes = fn (string $t) => strtr(mb_strtolower($t), ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n']);
        $palabras = array_values(array_filter(preg_split('/\s+/u', $sinTildes(trim($data['q']))), fn ($p) => mb_strlen($p) >= 2));
        if (! $palabras) {
            return response()->json(['message' => 'Escriba al menos un nombre o apellido.', 'estudiantes' => []], 422);
        }

        $columna = "translate(lower(nombre_completo), 'áéíóúüñ', 'aeiouun')";
        $consulta = Estudiante::query()->where('activo', true);
        foreach ($palabras as $p) {
            $consulta->whereRaw("$columna LIKE ?", ['%'.addcslashes($p, '%_\\').'%']);
        }
        $habilitados = Habilitacion::where('examen_id', $examen->id)->where('habilitado', true)->pluck('estudiante_id')->all();

        $estudiantes = $consulta->with(['carrera', 'carreras'])
            ->orderByRaw('CASE WHEN EXISTS (SELECT 1 FROM habilitaciones h WHERE h.estudiante_id = estudiantes.id AND h.examen_id = ? AND h.habilitado) THEN 0 ELSE 1 END', [$examen->id])
            ->orderBy('nombre_completo')
            ->limit(8)
            ->get()
            ->map(fn (Estudiante $e) => [
                'id' => $e->id,
                'nombre' => $e->nombre_completo,
                'codigo' => $e->codigo_universitario,
                'documento' => $e->documento_identidad,
                'carrera' => BuscarEstudiante::datos($e)['carrera'] ?? null,
                'habilitado' => in_array($e->id, $habilitados, true),
            ])
            ->values();

        return response()->json(['estudiantes' => $estudiantes]);
    }

    // Habilitados que todavia no registraron su ingreso ("Ver quienes faltan").
    public function faltantes(Request $request, Examen $examen)
    {
        if ($sinPermiso = self::sinPermisoControl($request, $examen)) {
            return $sinPermiso;
        }

        return Habilitacion::with('estudiante')
            ->where('examen_id', $examen->id)
            ->where('habilitado', true)
            ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('ingresos')->whereColumn('ingresos.habilitacion_id', 'habilitaciones.id'))
            ->get()
            ->map(fn (Habilitacion $h) => [
                'codigo' => $h->estudiante?->codigo_universitario,
                'nombre' => $h->estudiante?->nombre_completo,
            ])
            ->sortBy('nombre', SORT_NATURAL | SORT_FLAG_CASE)
            ->values();
    }

    private function nombreExamen(Examen $examen): string
    {
        $examen->loadMissing('materia');

        return trim(($examen->tipo_nombre ? $examen->tipo_nombre.' de ' : '').($examen->materia?->nombre ?? 'examen')
            .' ('.$examen->fecha?->format('d/m/Y').' '.substr((string) $examen->hora_inicio, 0, 5).')');
    }

    // Hora de inicio PROGRAMADA del examen (hora de La Paz).
    private function inicioExamen(Examen $examen): Carbon
    {
        return Carbon::parse($examen->fecha->format('Y-m-d').' '.substr((string) $examen->hora_inicio, 0, 5), self::TZ);
    }

    // Hora en que se toco "Iniciar examen" (null si todavia no se inicio).
    private function inicioReal(Examen $examen): ?Carbon
    {
        return $examen->iniciado_en ? Carbon::parse($examen->iniciado_en)->setTimezone(self::TZ) : null;
    }

    // Hora en que termina el examen. Observacion de la licenciada: el tiempo efectivo corre desde
    // "Iniciar examen" (inicio real + duracion); sin iniciar, inicio programado + duracion.
    private function finExamen(Examen $examen): Carbon
    {
        return $examen->finEfectivo();
    }

    // Terminado el examen ya no se registran ingresos ni se cambia su estado.
    private function respuestaTerminado(Examen $examen)
    {
        $fin = $this->finExamen($examen);
        if (Carbon::now()->lt($fin)) {
            return null;
        }

        return response()->json([
            'message' => 'El examen terminó a las '.$fin->format('H:i').'. Ya no se pueden registrar ingresos.',
            'terminado' => true,
            'ventana' => $this->ventana($examen),
        ], 422);
    }

    // Minutos de atraso respecto del inicio del examen ("Iniciar examen"). Mientras no se
    // inicie, nadie es tardio.
    private function minutosTarde(Examen $examen): ?int
    {
        $inicio = $this->inicioReal($examen);
        if (! $inicio) {
            return null;
        }
        $segundos = Carbon::now()->getTimestamp() - $inicio->getTimestamp();

        return $segundos > 0 ? (int) ceil($segundos / 60) : null;
    }

    private function iso($fechaHora): ?string
    {
        return $fechaHora ? Carbon::parse($fechaHora)->setTimezone(self::TZ)->toIso8601String() : null;
    }

    // Monitoreo del examen en curso (Reportes): mismo estado que ve Control de ingreso.
    public function ventanaDe(Examen $examen): array
    {
        return $this->ventana($examen);
    }

    // Monitoreo: examenes de hoy que el usuario controla, con su estado (sin los cancelados).
    public function resumenParaMonitoreo(Examen $examen): array
    {
        $v = $this->ventana($examen);

        return $this->resumenExamen($examen) + [
            'iniciado' => $v['iniciado'],
            'terminado' => $v['terminado'],
            'fin' => $v['fin'],
            'ingresados' => $v['ingresados'],
            'habilitados' => $v['habilitados'],
        ];
    }

    // Estado del ingreso al examen: abierto, completo (ingresaron todos los habilitados; se
    // calcula, asi que si se habilita a alguien mas vuelve a quedar abierto) o cerrado a mano.
    // Incluye el lapso de ingreso: desde el primer ingreso hasta el cierre.
    private function ventana(Examen $examen): array
    {
        $examen->loadMissing(['cerradoPor', 'iniciadoPor', 'terminadoPor']);
        $d = Ingreso::query()
            ->whereHas('habilitacion', fn ($q) => $q->where('examen_id', $examen->id))
            ->toBase()
            ->selectRaw('count(*) AS total, min(fecha_hora_ingreso) AS primero, max(fecha_hora_ingreso) AS ultimo, count(*) FILTER (WHERE minutos_tarde > 0) AS tardios')
            ->first();
        $ingresados = (int) ($d->total ?? 0);
        $habilitados = Habilitacion::where('examen_id', $examen->id)->where('habilitado', true)->count();
        // Prueba con la licenciada: el ingreso ya no se cierra a mano (se quito "Cerrar ingreso");
        // la puerta la cierra el docente y los que no entraron quedan como ausentes.
        $manual = false;
        $completo = $habilitados > 0 && $ingresados >= $habilitados;
        $estado = $manual ? 'cerrado' : ($completo ? 'completo' : 'abierto');
        $fin = $manual ? $examen->ingreso_cerrado_en : ($completo ? $d->ultimo : null);
        $inicio = $this->inicioExamen($examen);
        $inicioReal = $this->inicioReal($examen);
        // El examen termina a la hora de inicio real + duracion (programada si no se inicio).
        $finExamen = $this->finExamen($examen);
        $duracion = $d->primero && $fin
            ? max(0, (int) round((Carbon::parse($fin)->getTimestamp() - Carbon::parse($d->primero)->getTimestamp()) / 60))
            : null;

        return [
            'estado' => $estado,
            'permitir_tardios' => $examen->permitir_tardios === null ? true : (bool) $examen->permitir_tardios,
            'inicio' => $inicio->format('H:i'),
            'inicio_iso' => $inicio->toIso8601String(),
            'ahora_iso' => Carbon::now(self::TZ)->toIso8601String(),
            // "Iniciar examen": inicio real, quien lo inicio y fin del examen (inicio real + duracion).
            'iniciado' => (bool) $inicioReal,
            'inicio_real' => $inicioReal?->format('H:i'),
            'inicio_real_iso' => $inicioReal?->toIso8601String(),
            'iniciado_por' => $inicioReal ? $examen->iniciadoPor?->nombre_completo : null,
            'fin' => $finExamen->format('H:i'),
            'fin_iso' => $finExamen->toIso8601String(),
            'duracion_examen' => (int) $examen->duracion_min,
            'terminado' => Carbon::now()->greaterThanOrEqualTo($finExamen),
            // "Terminar examen": terminado a mano, por quien, y si todavia se puede reanudar.
            'terminado_manual' => (bool) $examen->terminado_en,
            'terminado_por' => $examen->terminado_en ? $examen->terminadoPor?->nombre_completo : null,
            'puede_reanudar' => (bool) $examen->terminado_en && Carbon::now()->lt($examen->finPorDuracion()),
            'ingresados' => $ingresados,
            'habilitados' => $habilitados,
            'faltan' => max(0, $habilitados - $ingresados),
            'tardios' => (int) ($d->tardios ?? 0),
            'primer_ingreso' => $d->primero ? Carbon::parse($d->primero)->setTimezone(self::TZ)->format('H:i') : null,
            'primer_ingreso_iso' => $this->iso($d->primero),
            'cierre' => $fin ? Carbon::parse($fin)->setTimezone(self::TZ)->format('H:i') : null,
            'cierre_iso' => $this->iso($fin),
            'cerrado_por' => $manual ? $examen->cerradoPor?->nombre_completo : null,
            'duracion_min' => $duracion,
        ];
    }

    // Si la ventana no deja registrar el ingreso: ingreso cerrado a mano. Prueba con la
    // licenciada: los que llegan despues de iniciar el examen siempre entran como tardios; para
    // que no entren mas se cierra el ingreso.
    private function bloqueoVentana(Examen $examen): ?array
    {
        $v = $this->ventana($examen);
        if ($v['estado'] === 'cerrado') {
            return [
                'motivo' => Riesgo::INGRESO_CERRADO,
                'titulo' => 'Ingreso cerrado',
                'mensaje' => "El ingreso a este examen se cerró a las {$v['cierre']}"
                    .($v['cerrado_por'] ? " ({$v['cerrado_por']})" : '').'.',
            ];
        }
        return null;
    }

    // Ingreso tardio registrado: queda en la central de riesgos con su incidencia (como las
    // expulsiones y situaciones excepcionales).
    private function registrarTardio(Request $request, Examen $examen, Estudiante $estudiante, int $minutos): void
    {
        $intento = $this->registrarIntento($request, $examen, $estudiante, Riesgo::INGRESO_TARDIO);
        $tipoId = TipoIncidencia::where('codigo', 'INGRESO_TARDIO')->value('id');
        if ($tipoId && ! Incidencia::where('intento_id', $intento->id)->exists()) {
            Incidencia::create([
                'examen_id' => $examen->id,
                'estudiante_id' => $estudiante->id,
                'tipo_incidencia_id' => $tipoId,
                'descripcion' => "Ingresó {$minutos} min después del inicio del examen (".$this->inicioReal($examen)?->format('H:i').').',
                'fecha_hora' => Carbon::now(),
                'usuario_id' => $request->user()->id,
                'intento_id' => $intento->id,
            ]);
        }
    }

}
