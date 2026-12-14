<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Carrera;
use App\Models\Estudiante;
use App\Models\Examen;
use App\Models\Habilitacion;
use App\Models\Incidencia;
use App\Models\InscripcionExamen;
use App\Models\IntentoIngreso;
use App\Models\TipoIncidencia;
use App\Support\CorreoEstudiante;
use App\Support\Historial;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

// Importacion de la lista de estudiantes de un examen desde Excel (reemplaza a la
// invitacion por correo, HU-41). El frontend lee el archivo .xlsx y envia sus filas; aqui se
// validan TODAS antes de guardar nada:
// - Si alguna fila tiene un error (dato faltante o con formato invalido, carrera que no
//   existe, dato repetido dentro del mismo Excel), se rechaza TODO el archivo.
// - Las filas validas de estudiantes nuevos se registran y quedan INSCRITAS y HABILITADAS
//   en el examen elegido.
// - Si una fila corresponde a un estudiante que YA esta registrado en el sistema (mismo
//   codigo, documento, correo o nombres y apellidos), es un DUPLICADO: no se registra, no se
//   inscribe ni se habilita, y queda una incidencia en la central de riesgos del examen.
// Con "confirmar" en falso solo se revisa el archivo (vista previa); con "confirmar" en
// verdadero se guarda.
class ImportacionController extends Controller
{
    public const MAX_FILAS = 3000;

    // Nombre que se muestra de un estudiante importado sin nombre (hasta que se complete).
    public const SIN_NOMBRE = 'Sin nombre registrado';

    // Motivo con el que el duplicado aparece en la central de riesgos (intentos_ingreso).
    public const MOTIVO_DUPLICADO = \App\Support\Riesgo::DUPLICADO_IMPORTACION;

    // Tipo de incidencia de los duplicados de la importacion.
    public const TIPO_DUPLICADO = 'DUPLICADO';

    // Plantilla vacia con las columnas del formato valido.
    public function plantilla()
    {
        return response()->download(
            resource_path('plantillas/plantilla_importar_estudiantes.xlsx'),
            'plantilla_importar_estudiantes.xlsx'
        );
    }

    public function importar(Request $request, Examen $examen)
    {
        if (! $examen->puedeGestionar($request->user())) {
            return response()->json(['message' => ExamenController::SIN_PERMISO], 403);
        }

        // Solo se importan listas a examenes programados (que todavia no empezaron). Con el examen
        // en curso, finalizado o cancelado la inscripcion ya esta cerrada.
        $estado = $examen->estado_actual ?? $examen->estado;
        if ($estado !== 'programado') {
            return response()->json([
                'message' => 'No se puede importar la lista de estudiantes: el examen está '.$estado
                    .'. Solo se puede importar a exámenes programados, antes de que empiecen.',
                'examen_no_programado' => true,
                'estado' => $estado,
            ], 422);
        }

        $data = $request->validate([
            'filas' => ['required', 'array', 'min:1', 'max:'.self::MAX_FILAS],
            'filas.*.fila' => ['required', 'integer', 'min:1'],
            'filas.*.codigo_universitario' => ['nullable'],
            'filas.*.documento_identidad' => ['nullable'],
            'filas.*.nombres' => ['nullable'],
            'filas.*.apellidos' => ['nullable'],
            'filas.*.correo_institucional' => ['nullable'],
            'filas.*.carrera' => ['nullable'],
            'confirmar' => ['sometimes', 'boolean'],
            // Presentacion final: enviar a cada estudiante NUEVO un correo con sus datos y su QR.
            'enviar_correos' => ['sometimes', 'boolean'],
            // Carrera de los estudiantes cuya planilla no trae la carrera (por defecto, la
            // carrera de la asignatura del examen).
            'carrera_predeterminada_id' => ['nullable', 'integer', 'exists:carreras,id'],
        ], [
            'filas.required' => 'El archivo no tiene estudiantes.',
            'filas.min' => 'El archivo no tiene estudiantes.',
            'filas.max' => 'El archivo tiene más de '.self::MAX_FILAS.' estudiantes. Divídelo en varios archivos.',
        ]);

        $examen->loadMissing('materia');
        $carreraPredeterminada = Carrera::find($data['carrera_predeterminada_id'] ?? $examen->materia?->carrera_id);
        $revision = $this->revisar($data['filas'], $examen, $carreraPredeterminada);
        $errores = collect($revision)->sum(fn ($f) => count($f['errores']));

        $resumen = [
            'total' => count($revision),
            'nuevos' => collect($revision)->where('estado', 'nuevo')->count(),
            'existentes' => collect($revision)->where('estado', 'existente')->count(),
            'ya_inscritos' => collect($revision)->where('estado', 'inscrito')->count(),
            'duplicados' => collect($revision)->where('estado', 'duplicado')->count(),
            'errores' => $errores,
        ];

        // Se rechaza todo el archivo si alguna fila tiene un error.
        if ($errores > 0) {
            return response()->json([
                'message' => $errores === 1
                    ? 'El archivo tiene 1 error. Corrige el Excel y vuelve a subirlo: no se importó ningún estudiante.'
                    : "El archivo tiene {$errores} errores. Corrige el Excel y vuelve a subirlo: no se importó ningún estudiante.",
                'filas' => $revision,
                'resumen' => $resumen,
            ], 422);
        }

        if (! ($data['confirmar'] ?? false)) {
            // Aviso si con esta lista se supera la capacidad de los ambientes del examen
            // (se puede importar igual y agregar otra aula en "Editar examen").
            return response()->json([
                'filas' => $revision,
                'resumen' => $resumen,
                'capacidad' => $this->capacidad($examen, $resumen['nuevos'] + $resumen['existentes'], false),
            ]);
        }

        $usuarioId = $request->user()->id;
        $tipoDuplicado = $this->tipoDuplicado();

        $nuevosIds = [];
        DB::transaction(function () use ($revision, $examen, $usuarioId, $tipoDuplicado, &$nuevosIds) {
            $hoy = now('America/La_Paz')->toDateString();
            $ahora = Carbon::now();

            // Presentacion final: listas masivas (cientos o miles de estudiantes). Los nuevos se
            // guardan por lotes (unas pocas consultas por cada 500 estudiantes) en lugar de una por
            // estudiante; la importacion queda en el historial como una sola operacion.
            foreach (collect($revision)->where('estado', 'nuevo')->chunk(500) as $lote) {
                DB::table('estudiantes')->insert($lote->map(fn ($f) => [
                    'codigo_universitario' => $f['codigo_universitario'],
                    'documento_identidad' => $f['documento_identidad'] !== '' ? $f['documento_identidad'] : null,
                    'nombres' => $f['nombres'] !== '' ? $f['nombres'] : null,
                    'apellidos' => $f['apellidos'] !== '' ? $f['apellidos'] : null,
                    'nombre_completo' => ($f['nombres'] === '' && $f['apellidos'] === '')
                        ? self::SIN_NOMBRE
                        : mb_substr(trim(preg_replace('/\s+/u', ' ', $f['nombres'].' '.$f['apellidos'])), 0, 100),
                    'correo_institucional' => $f['correo_institucional'],
                    'carrera_id' => $f['carrera_id'],
                    'activo' => true,
                    'created_at' => $ahora,
                    'updated_at' => $ahora,
                ])->values()->all());

                $ids = DB::table('estudiantes')
                    ->whereIn('codigo_universitario', $lote->pluck('codigo_universitario')->all())
                    ->pluck('id', 'codigo_universitario');
                $filas = $lote->map(fn ($f) => ['id' => $ids[$f['codigo_universitario']], 'carrera' => $f['carrera_id']])->values();
                array_push($nuevosIds, ...$filas->pluck('id')->all());

                DB::table('estudiante_carrera')->insert($filas->map(fn ($e) => [
                    'estudiante_id' => $e['id'], 'carrera_id' => $e['carrera'], 'fecha_inicio' => $hoy,
                ])->all());
                DB::table('inscripciones_examen')->insert($filas->map(fn ($e) => [
                    'examen_id' => $examen->id, 'estudiante_id' => $e['id'], 'registrado_por' => $usuarioId,
                    'created_at' => $ahora, 'updated_at' => $ahora,
                ])->all());
                DB::table('habilitaciones')->insert($filas->map(fn ($e) => [
                    'examen_id' => $examen->id, 'estudiante_id' => $e['id'], 'habilitado' => true, 'registrado_por' => $usuarioId,
                    'created_at' => $ahora, 'updated_at' => $ahora,
                ])->all());
            }

            // Ya registrados con los mismos datos: se inscriben y habilitan en este examen, tambien
            // por lotes (si ya tenian una inscripcion o habilitacion en el examen, se respeta).
            foreach (collect($revision)->where('estado', 'existente')->pluck('estudiante_existente_id')->chunk(500) as $lote) {
                DB::table('inscripciones_examen')->insertOrIgnore($lote->map(fn ($id) => [
                    'examen_id' => $examen->id, 'estudiante_id' => $id, 'registrado_por' => $usuarioId,
                    'created_at' => $ahora, 'updated_at' => $ahora,
                ])->values()->all());
                DB::table('habilitaciones')->insertOrIgnore($lote->map(fn ($id) => [
                    'examen_id' => $examen->id, 'estudiante_id' => $id, 'habilitado' => true, 'registrado_por' => $usuarioId,
                    'created_at' => $ahora, 'updated_at' => $ahora,
                ])->values()->all());
            }

            // Registrados sin documento o sin nombre: se completan con los datos de esta planilla.
            $idsRegistrados = collect($revision)->whereIn('estado', ['existente', 'inscrito'])->pluck('estudiante_existente_id');
            $sinDocumento = DB::table('estudiantes')->whereIn('id', $idsRegistrados)->whereNull('documento_identidad')->pluck('id')->flip();
            $sinNombre = DB::table('estudiantes')->whereIn('id', $idsRegistrados)->where('nombre_completo', self::SIN_NOMBRE)->pluck('id')->flip();

            foreach ($revision as $f) {
                if ($f['estado'] === 'nuevo') {
                    continue;
                }

                // Presentacion final: estudiante ya registrado con los MISMOS datos (por ejemplo,
                // la misma lista importada para otro examen): no se vuelve a registrar; se inscribe
                // y se habilita en este examen. Si ya tenia una habilitacion en el examen, se respeta.
                // Si el estudiante se registro sin documento y esta planilla lo trae, se completa.
                if (in_array($f['estado'], ['existente', 'inscrito'], true) && $f['documento_identidad'] !== ''
                    && isset($sinDocumento[$f['estudiante_existente_id']])) {
                    Estudiante::whereKey($f['estudiante_existente_id'])->whereNull('documento_identidad')
                        ->update(['documento_identidad' => $f['documento_identidad']]);
                }
                // Igual con el nombre, si se importo sin nombre y esta planilla lo trae.
                if (in_array($f['estado'], ['existente', 'inscrito'], true) && ($f['nombres'] !== '' || $f['apellidos'] !== '')
                    && isset($sinNombre[$f['estudiante_existente_id']])) {
                    $registrado = Estudiante::find($f['estudiante_existente_id']);
                    if ($registrado?->nombre_completo === self::SIN_NOMBRE) {
                        $registrado->update(['nombres' => $f['nombres'] ?: null, 'apellidos' => $f['apellidos'] ?: null]);
                    }
                }

                if ($f['estado'] === 'existente') {
                    continue; // ya se inscribieron y habilitaron arriba, por lotes
                }

                // Ya estaba inscrito en este examen (la lista se importo otra vez): no se vuelve
                // a inscribir. Presentacion final (observacion de la ingeniera): una importacion
                // repetida es un error de quien importa (docente o administrador), no un riesgo,
                // por eso NO va a la central de riesgos: solo se muestra una advertencia.
                if ($f['estado'] === 'inscrito') {
                    continue;
                }

                // Duplicado: queda en la central de riesgos del examen con su incidencia.
                $intento = IntentoIngreso::create([
                    'examen_id' => $examen->id,
                    'estudiante_id' => $f['estudiante_existente_id'],
                    'codigo_ingresado' => mb_substr($f['codigo_universitario'], 0, 30),
                    'motivo_rechazo' => self::MOTIVO_DUPLICADO,
                    'fecha_hora' => $ahora,
                    'usuario_id' => $usuarioId,
                ]);
                Incidencia::create([
                    'examen_id' => $examen->id,
                    'estudiante_id' => $f['estudiante_existente_id'],
                    'tipo_incidencia_id' => $tipoDuplicado,
                    'descripcion' => mb_substr('Importación desde Excel, fila '.$f['fila'].': '
                        .$f['codigo_universitario'].' — '.$f['nombres'].' '.$f['apellidos'].'. '
                        .implode(' ', $f['duplicado']).' No se inscribió ni se habilitó en el examen y no puede registrar su ingreso.', 0, 1000),
                    'fecha_hora' => $ahora,
                    'usuario_id' => $usuarioId,
                    'intento_id' => $intento->id,
                ]);
            }
        });

        $examen->loadMissing('materia');
        Historial::registrar(
            'Importar',
            'Estudiantes',
            'Importación de la lista de estudiantes del examen '.($examen->materia?->nombre ?? $examen->id)
                .' del '.$examen->fecha?->format('d/m/Y').': '.$resumen['nuevos'].' registrados, inscritos y habilitados; '
                .$resumen['existentes'].' ya registrados inscritos y habilitados; '.$resumen['ya_inscritos'].' ya estaban inscritos; '
                .$resumen['duplicados'].' duplicados enviados a la central de riesgos.',
            $examen
        );

        $hora = now('America/La_Paz')->format('H:i:s');
        $mensaje = match (true) {
            $resumen['nuevos'] === 0 => "Importación completada a las {$hora}: ningún estudiante nuevo para registrar.",
            $resumen['nuevos'] === 1 => "1 estudiante registrado, inscrito y habilitado con éxito a las {$hora}.",
            default => "{$resumen['nuevos']} estudiantes registrados, inscritos y habilitados con éxito a las {$hora}.",
        };
        if ($resumen['existentes'] > 0) {
            $mensaje .= $resumen['existentes'] === 1
                ? ' 1 estudiante que ya estaba registrado fue inscrito y habilitado.'
                : ' '.$resumen['existentes'].' estudiantes que ya estaban registrados fueron inscritos y habilitados.';
        }
        if ($resumen['duplicados'] > 0) {
            $mensaje .= $resumen['duplicados'] === 1
                ? ' 1 estudiante duplicado no se importó y quedó como incidencia en la central de riesgos.'
                : ' '.$resumen['duplicados'].' estudiantes duplicados no se importaron y quedaron como incidencia en la central de riesgos.';
        }

        // Presentacion final: correo con sus datos, su QR y el examen a cada estudiante NUEVO y
        // tambien a los que YA estaban registrados y se inscribieron en este examen (mismo formato
        // de correo). Se envian despues de responder, para no hacer esperar a la pantalla.
        $correos = 0;
        $paraCorreo = array_values(array_unique(array_merge(
            $nuevosIds,
            collect($revision)->where('estado', 'existente')->pluck('estudiante_existente_id')->filter()->all()
        )));
        if (($data['enviar_correos'] ?? false) && $paraCorreo) {
            $correos = count($paraCorreo);
            CorreoEstudiante::enviarDespues($paraCorreo, $examen, $request->user()?->nombre_completo);
            $mensaje .= $correos === 1
                ? ' Se está enviando 1 correo con sus datos y su código QR.'
                : " Se están enviando {$correos} correos con sus datos y su código QR (puede tardar unos minutos).";
        }

        // Importacion repetida (la lista traia estudiantes ya inscritos en el examen): el frontend
        // muestra una advertencia. No se registra en la central de riesgos.
        return response()->json([
            'message' => $mensaje,
            'filas' => $revision,
            'resumen' => $resumen,
            'importacion_repetida' => $resumen['ya_inscritos'] > 0,
            'correos_enviandose' => $correos,
            'capacidad' => $this->capacidad($examen, 0, true),
            'aviso_repetida' => $resumen['ya_inscritos'] === 1
                ? '1 estudiante de la lista ya estaba inscrito en este examen y no se volvió a inscribir.'
                : $resumen['ya_inscritos'].' estudiantes de la lista ya estaban inscritos en este examen y no se volvieron a inscribir.',
        ], 201);
    }

    // Lugares de los ambientes del examen frente a los estudiantes inscritos (los activos que ya
    // estaban mas los que se van a agregar con la lista). No bloquea la importacion: solo avisa.
    private function capacidad(Examen $examen, int $agregados, bool $importado): array
    {
        $examen->load(['ambientes', 'ambiente']);
        $ambientes = $examen->ambientes->isNotEmpty() ? $examen->ambientes : collect([$examen->ambiente])->filter();
        $lugares = (int) $ambientes->sum('capacidad_maxima');
        $inscritos = InscripcionExamen::where('examen_id', $examen->id)
            ->whereHas('estudiante', fn ($q) => $q->where('activo', true))
            ->count();
        $total = $inscritos + $agregados;
        $faltan = max(0, $total - $lugares);
        $nombres = $ambientes->pluck('nombre')->join(', ', ' y ');
        $excede = $lugares > 0 && $faltan > 0;

        $mensaje = null;
        if ($excede) {
            $mensaje = $importado
                ? "El examen tiene {$total} estudiantes inscritos y sus ambientes ({$nombres}) tienen {$lugares} lugares: "
                    .($faltan === 1 ? 'falta 1 lugar.' : "faltan {$faltan} lugares.").' Agrega otra aula en "Editar examen".'
                : "Con esta lista el examen tendría {$total} estudiantes inscritos, pero sus ambientes ({$nombres}) tienen {$lugares} lugares: "
                    .($faltan === 1 ? 'falta 1 lugar.' : "faltan {$faltan} lugares.").' Puedes importar igual y agregar otra aula en "Editar examen".';
        }

        return [
            'lugares' => $lugares,
            'inscritos' => $total,
            'faltan' => $faltan,
            'excede' => $excede,
            'ambientes' => $nombres,
            'mensaje' => $mensaje,
        ];
    }

    // ---------------------------------------------------------------------

    // Revisa cada fila: limpia los datos, valida el formato, busca la carrera y detecta
    // repetidos dentro del archivo y estudiantes ya registrados (duplicados).
    // Codigo del plan de estudios de la FCyT (horarios SAGAA 2-2026) -> codigo de la carrera.
    private const PLANES = [
        '411702' => 'SIS', '419701' => 'SIS', '134111' => 'INF', '320902' => 'CIV', '299701' => 'ELT',
        '650001' => 'ELM', '409701' => 'ALI', '399501' => 'BIO', '165221' => 'BTC', '429701' => 'ELN',
        '166231' => 'ENE', '309801' => 'IND', '319801' => 'MEC', '339701' => 'QUI', '389701' => 'LQU',
        '359201' => 'LFI', '760101' => 'DFI', '114071' => 'DMA', '439801' => 'IMA', '349701' => 'LMA',
    ];

    private function revisar(array $filas, Examen $examen, ?Carrera $carreraPredeterminada = null): array
    {
        $carreras = Carrera::where('activo', true)->get();
        $porNombre = [];
        foreach ($carreras as $c) {
            $porNombre[self::clave($c->nombre)] = $c;
            $porNombre[self::clave($c->codigo)] = $c;
        }
        // Las listas de la UMSS (websis) traen en "Carrera" el codigo del plan de estudios
        // (411702 = Ing. de Sistemas, 134111 = Ing. Informatica...).
        $porCodigoCarrera = $carreras->keyBy('codigo');
        foreach (self::PLANES as $plan => $codigo) {
            if (isset($porCodigoCarrera[$codigo])) {
                $porNombre[self::clave($plan)] = $porCodigoCarrera[$codigo];
            }
        }

        // Datos ya registrados (tambien los estudiantes eliminados, que se conservan).
        $existentes = Estudiante::query()->get(['id', 'codigo_universitario', 'documento_identidad', 'correo_institucional', 'nombre_completo', 'nombres', 'apellidos', 'activo']);
        $activos = $existentes->pluck('activo', 'id');
        $porId = $existentes->keyBy('id');
        $inscritos = InscripcionExamen::where('examen_id', $examen->id)->pluck('estudiante_id')->flip();
        $porCodigo = $porDocumento = $porCorreo = $porNombreCompleto = [];
        foreach ($existentes as $e) {
            $porCodigo[mb_strtolower(trim((string) $e->codigo_universitario))] = $e->id;
            $doc = self::numeroDocumento((string) $e->documento_identidad);
            if ($doc !== '') {
                $porDocumento[$doc] = $e->id;
            }
            $porCorreo[mb_strtolower(trim((string) $e->correo_institucional))] = $e->id;
            if ($e->nombre_completo !== self::SIN_NOMBRE) {
                $porNombreCompleto[self::claveNombre((string) $e->nombre_completo)] = $e->id;
            }
        }

        $vistos = ['codigo' => [], 'documento' => [], 'correo' => [], 'nombre' => []];
        $resultado = [];

        foreach ($filas as $fila) {
            $f = [
                'fila' => (int) $fila['fila'],
                'codigo_universitario' => self::texto($fila['codigo_universitario'] ?? ''),
                'documento_identidad' => self::texto($fila['documento_identidad'] ?? ''),
                // Presentacion final: nombres con la primera letra de cada palabra en mayuscula.
                'nombres' => \App\Support\Texto::nombrePropio(self::texto($fila['nombres'] ?? '')),
                'apellidos' => \App\Support\Texto::nombrePropio(self::texto($fila['apellidos'] ?? '')),
                'correo_institucional' => mb_strtolower(self::texto($fila['correo_institucional'] ?? '')),
                'carrera' => self::texto($fila['carrera'] ?? ''),
                'carrera_id' => null,
                'errores' => [],
                // Presentacion final: observaciones que no impiden importar (correo o carrera
                // completados por el sistema, documento no informado).
                'avisos' => [],
                'duplicado' => [],
                'estudiante_existente_id' => null,
            ];
            $err = &$f['errores'];

            // Formato de cada dato (mismos mensajes que "Registrar estudiante").
            if ($f['codigo_universitario'] === '') {
                $err[] = 'El campo Código universitario es obligatorio.';
            } elseif (! preg_match('/^[0-9]+$/', $f['codigo_universitario'])) {
                $err[] = 'El código universitario solo contiene números.';
            } elseif (mb_strlen($f['codigo_universitario']) > 15) {
                $err[] = 'El campo Código universitario tiene un límite de 15 caracteres numéricos.';
            }

            // Presentacion final: el documento de identidad es opcional (muchas planillas no lo
            // traen). Si viene, se valida; un valor sin numeros ("-", "S/N") se toma como vacio.
            if ($f['documento_identidad'] !== '' && self::numeroDocumento($f['documento_identidad']) === '') {
                $f['documento_identidad'] = '';
            }
            if (mb_strlen($f['documento_identidad']) > 20) {
                $err[] = 'El campo Documento de identidad tiene un límite de 20 caracteres.';
            }

            // Presentacion final (indicacion de la ingeniera): son obligatorios el codigo SIS, los
            // nombres, los apellidos y el correo institucional. El documento y la carrera son opcionales.
            foreach (['nombres' => 'Nombres', 'apellidos' => 'Apellidos'] as $campo => $etiqueta) {
                if ($f[$campo] === '') {
                    $err[] = "El campo {$etiqueta} es obligatorio.";
                } elseif (! preg_match("/^[\\pL\\s.'’-]+$/u", $f[$campo])) {
                    $err[] = 'Los '.mb_strtolower($etiqueta).' solo contienen letras.';
                } elseif (mb_strlen($f[$campo]) > 50) {
                    $err[] = "El campo {$etiqueta} tiene un límite de 50 caracteres.";
                }
            }

            // Correo institucional obligatorio: debe ser CodigoUniversitario@est.umss.edu (ahi le
            // llega el correo con su QR).
            if ($f['correo_institucional'] === '') {
                $err[] = 'El campo Correo institucional es obligatorio.';
            } elseif (! preg_match('/^[0-9]+@est\.umss\.edu$/', $f['correo_institucional'])
                || mb_strlen($f['correo_institucional']) > 100
                || ($f['codigo_universitario'] !== '' && $f['correo_institucional'] !== mb_strtolower($f['codigo_universitario']).'@est.umss.edu')) {
                $err[] = 'El correo debe ser CódigoSIS@est.umss.edu.';
            }

            // Carrera: la de la planilla si existe en el sistema; si no viene o no se reconoce, la
            // carrera elegida al importar (por defecto, la de la asignatura del examen).
            if ($f['carrera'] !== '' && isset($porNombre[self::clave($f['carrera'])])) {
                $f['carrera_id'] = $porNombre[self::clave($f['carrera'])]->id;
                $f['carrera'] = $porNombre[self::clave($f['carrera'])]->nombre;
            } elseif ($carreraPredeterminada) {
                if ($f['carrera'] !== '') {
                    $f['avisos'][] = 'Carrera "'.$f['carrera'].'" no reconocida: se usará '.$carreraPredeterminada->nombre.'.';
                }
                $f['carrera_id'] = $carreraPredeterminada->id;
                $f['carrera'] = $carreraPredeterminada->nombre;
            } elseif ($f['carrera'] === '') {
                $err[] = 'El campo Carrera es obligatorio.';
            } else {
                $err[] = 'La carrera "'.$f['carrera'].'" no existe en el sistema.';
            }

            // Datos repetidos dentro del mismo archivo: es un error del Excel.
            $claves = [
                'codigo' => [mb_strtolower($f['codigo_universitario']), 'El código universitario'],
                'documento' => [self::numeroDocumento($f['documento_identidad']), 'El documento de identidad'],
                'correo' => [$f['correo_institucional'], 'El correo institucional'],
                'nombre' => [self::claveNombre($f['nombres'].' '.$f['apellidos']), 'El estudiante con estos nombres y apellidos'],
            ];
            foreach ($claves as $tipo => [$valor, $texto]) {
                if ($valor === '' || $valor === ' ') {
                    continue;
                }
                if (isset($vistos[$tipo][$valor])) {
                    // Presentacion final (listas masivas): dos estudiantes con el mismo nombre y
                    // distinto codigo SIS son homonimos, no un error; el codigo es el que identifica.
                    if ($tipo === 'nombre') {
                        $f['avisos'][] = "Homónimo de la fila {$vistos[$tipo][$valor]} (otro código SIS).";
                    } else {
                        $err[] = "{$texto} está repetido en la fila {$vistos[$tipo][$valor]} del archivo.";
                    }
                } else {
                    $vistos[$tipo][$valor] = $f['fila'];
                }
            }

            // Presentacion final: estudiante ya registrado en el sistema.
            // - Con los MISMOS datos (codigo, documento, correo y nombres) es el mismo estudiante
            //   (por ejemplo, la misma lista importada para otro examen): no se vuelve a registrar,
            //   se inscribe y se habilita en este examen ("existente"), o ya estaba inscrito.
            // - Con datos que no coinciden (el codigo con otro documento o nombre, el documento de
            //   otro estudiante, etc.) es un DUPLICADO: no se inscribe ni se habilita y queda una
            //   incidencia en la central de riesgos.
            if (! $err) {
                $idCod = $porCodigo[mb_strtolower($f['codigo_universitario'])] ?? null;
                $sinDocumento = $f['documento_identidad'] === '';
                $idDoc = $sinDocumento ? null : ($porDocumento[self::numeroDocumento($f['documento_identidad'])] ?? null);
                $idCorreo = $porCorreo[$f['correo_institucional']] ?? null;
                $sinNombre = $f['nombres'] === '' && $f['apellidos'] === '';
                $idNom = $sinNombre ? null : ($porNombreCompleto[self::claveNombre($f['nombres'].' '.$f['apellidos'])] ?? null);
                // Presentacion final (listas masivas): el nombre NO identifica al estudiante, el
                // codigo SIS si. Otro estudiante registrado con el mismo nombre y otro codigo es un
                // homonimo: se avisa, pero se registra igual.
                if ($idNom && $idNom !== $idCod && ! $idCod) {
                    $f['avisos'][] = 'Homónimo de un estudiante ya registrado (código '
                        .($porId[$idNom]->codigo_universitario ?? '').'): se registra igual.';
                }
                $ids = array_values(array_unique(array_filter([$idCod, $idDoc, $idCorreo])));

                if ($ids) {
                    $id = $idCod ?? $idDoc ?? $idCorreo;
                    $f['estudiante_existente_id'] = $id;
                    // Es el mismo estudiante si coinciden el codigo, el nombre (sin importar tildes,
                    // mayusculas ni el orden de nombres y apellidos), el correo y, si la planilla
                    // lo trae, el documento (si el registrado no tenia documento, se completa).
                    $documentoCoincide = $sinDocumento || $idDoc === $idCod
                        || ($idDoc === null && blank(($porId[$idCod] ?? null)?->documento_identidad));
                    // Igual con el nombre: si la planilla no lo trae, o el registrado no tenia nombre.
                    $registrado = ($porId[$idCod] ?? null);
                    // (se compara con el nombre del estudiante de ese codigo, por si hay homonimos).
                    $nombreCoincide = $sinNombre || ($registrado?->nombre_completo === self::SIN_NOMBRE)
                        || ($registrado && self::claveNombre((string) $registrado->nombre_completo) === self::claveNombre($f['nombres'].' '.$f['apellidos']));
                    $mismo = count($ids) === 1 && $idCod && $documentoCoincide && $idCorreo === $idCod && $nombreCoincide;

                    if ($mismo && ($activos[$id] ?? false)) {
                        $f['estado_existente'] = isset($inscritos[$id]) ? 'inscrito' : 'existente';
                    } elseif ($mismo) {
                        $f['duplicado'][] = 'El estudiante fue eliminado del sistema.';
                    } else {
                        if ($idCod && ! $documentoCoincide) {
                            $f['duplicado'][] = 'Este código SIS ya está registrado con otro CI.';
                        }
                        if ($idCod && ! $nombreCoincide) {
                            $f['duplicado'][] = 'Este código SIS ya está registrado con otro nombre.';
                        }
                        if ($idDoc && $idDoc !== $idCod) {
                            $f['duplicado'][] = 'Este CI ya pertenece a otro estudiante.';
                        }
                        if ($idCorreo && $idCorreo !== $idCod) {
                            $f['duplicado'][] = 'Este correo ya pertenece a otro estudiante.';
                        }
                        if (! $f['duplicado']) {
                            $f['duplicado'][] = 'Los datos no coinciden con los del estudiante registrado.';
                        }
                    }
                }
            }
            unset($err);

            $f['estado'] = $f['errores'] ? 'error' : ($f['duplicado'] ? 'duplicado' : ($f['estado_existente'] ?? 'nuevo'));
            unset($f['estado_existente']);
            $resultado[] = $f;
        }

        return $resultado;
    }

    private function tipoDuplicado(): int
    {
        return TipoIncidencia::firstOrCreate(
            ['codigo' => self::TIPO_DUPLICADO],
            ['descripcion' => 'Estudiante duplicado en la importación']
        )->id;
    }

    // Texto de una celda: sin espacios de mas. Los numeros de Excel llegan sin decimales.
    private static function texto(mixed $valor): string
    {
        if (is_float($valor) && floor($valor) === $valor) {
            $valor = number_format($valor, 0, '.', '');
        }

        return trim(preg_replace('/\s+/u', ' ', (string) $valor));
    }

    // Para comparar nombres: sin tildes ni mayusculas y sin importar el orden de las palabras
    // ("PEREZ LOPEZ JUAN" = "Juan Pérez López").
    private static function claveNombre(string $texto): string
    {
        $palabras = preg_split('/\s+/u', self::clave($texto), -1, PREG_SPLIT_NO_EMPTY);
        sort($palabras);

        return implode(' ', $palabras);
    }

    private static function normalizar(string $texto): string
    {
        return mb_strtolower(trim(preg_replace('/\s+/u', ' ', $texto)));
    }

    // Para comparar carreras: sin mayusculas, sin tildes y sin espacios de mas.
    private static function clave(string $texto): string
    {
        $t = self::normalizar($texto);

        return strtr($t, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n']);
    }

    // Numero del documento sin la extension del departamento (CB, LP, SC, ...).
    private static function numeroDocumento(string $documento): string
    {
        return preg_replace('/[^0-9]/', '', $documento);
    }
}
