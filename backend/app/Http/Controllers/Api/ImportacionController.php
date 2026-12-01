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
use App\Support\Historial;
use App\Support\Riesgo;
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

    // Motivo con el que el duplicado aparece en la central de riesgos (intentos_ingreso).
    public const MOTIVO_DUPLICADO = \App\Support\Riesgo::DUPLICADO_IMPORTACION;

    // Tipo de incidencia de los duplicados de la importacion.
    public const TIPO_DUPLICADO = 'DUPLICADO';

    // Presentacion final: estudiantes que ya estaban inscritos en el examen (lista importada
    // otra vez). No se vuelven a inscribir y quedan en la central de riesgos con su incidencia.
    public const TIPO_INSCRIPCION_REPETIDA = 'INSCRIPCION_REPETIDA';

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
            'archivo' => ['nullable', 'string', 'max:255'],
        ], [
            'filas.required' => 'El archivo no tiene estudiantes.',
            'filas.min' => 'El archivo no tiene estudiantes.',
            'filas.max' => 'El archivo tiene más de '.self::MAX_FILAS.' estudiantes. Divídelo en varios archivos.',
        ]);

        $revision = $this->revisar($data['filas'], $examen);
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
            return response()->json(['filas' => $revision, 'resumen' => $resumen]);
        }

        $usuarioId = $request->user()->id;
        $tipoDuplicado = $this->tipoDuplicado();
        $tipoRepetida = $this->tipoInscripcionRepetida();

        $archivo = trim((string) ($data['archivo'] ?? '')) ?: 'Lista de Excel';

        DB::transaction(function () use ($revision, $examen, $usuarioId, $tipoDuplicado, $tipoRepetida, $resumen, $archivo) {
            $hoy = now('America/La_Paz')->toDateString();
            $ahora = Carbon::now();

            foreach ($revision as $f) {
                if ($f['estado'] === 'nuevo') {
                    $estudiante = Estudiante::create([
                        'codigo_universitario' => $f['codigo_universitario'],
                        'documento_identidad' => $f['documento_identidad'],
                        'nombres' => $f['nombres'],
                        'apellidos' => $f['apellidos'],
                        'correo_institucional' => $f['correo_institucional'],
                        'carrera_id' => $f['carrera_id'],
                    ]);
                    $estudiante->carreras()->attach($f['carrera_id'], ['fecha_inicio' => $hoy]);

                    InscripcionExamen::create([
                        'examen_id' => $examen->id,
                        'estudiante_id' => $estudiante->id,
                        'registrado_por' => $usuarioId,
                    ]);
                    Habilitacion::create([
                        'examen_id' => $examen->id,
                        'estudiante_id' => $estudiante->id,
                        'habilitado' => true,
                        'registrado_por' => $usuarioId,
                    ]);

                    continue;
                }

                // Presentacion final: estudiante ya registrado con los MISMOS datos (por ejemplo,
                // la misma lista importada para otro examen): no se vuelve a registrar; se inscribe
                // y se habilita en este examen. Si ya tenia una habilitacion en el examen, se respeta.
                if ($f['estado'] === 'existente') {
                    InscripcionExamen::firstOrCreate(
                        ['examen_id' => $examen->id, 'estudiante_id' => $f['estudiante_existente_id']],
                        ['registrado_por' => $usuarioId]
                    );
                    Habilitacion::firstOrCreate(
                        ['examen_id' => $examen->id, 'estudiante_id' => $f['estudiante_existente_id']],
                        ['habilitado' => true, 'registrado_por' => $usuarioId]
                    );

                    continue;
                }

                // Ya estaba inscrito en este examen (la lista se importo otra vez): no se vuelve
                // a inscribir. La importacion repetida se registra una sola vez, abajo.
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

            // Importacion repetida: UN solo registro en la central de riesgos (no uno por
            // estudiante), con el nombre del archivo y cuantos estudiantes ya estaban inscritos.
            if ($resumen['ya_inscritos'] > 0) {
                $n = $resumen['ya_inscritos'];
                $intento = IntentoIngreso::create([
                    'examen_id' => $examen->id,
                    'estudiante_id' => null,
                    'codigo_ingresado' => mb_substr($archivo, 0, 30),
                    'motivo_rechazo' => Riesgo::INSCRIPCION_REPETIDA,
                    'fecha_hora' => $ahora,
                    'usuario_id' => $usuarioId,
                ]);
                Incidencia::create([
                    'examen_id' => $examen->id,
                    'estudiante_id' => null,
                    'tipo_incidencia_id' => $tipoRepetida,
                    'descripcion' => mb_substr('Se intentó importar otra vez una lista de Excel ('.$archivo.') al examen: '
                        .($n === 1 ? '1 estudiante ya estaba inscrito' : "{$n} estudiantes ya estaban inscritos")
                        .' y no se volvieron a inscribir.', 0, 1000),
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
                .$resumen['existentes'].' ya registrados inscritos y habilitados; '.$resumen['ya_inscritos'].' ya estaban inscritos (enviados a la central de riesgos); '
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

        // Importacion repetida (la lista traia estudiantes ya inscritos en el examen): el frontend
        // muestra la advertencia de que fue enviada a la central de riesgos.
        return response()->json([
            'message' => $mensaje,
            'filas' => $revision,
            'resumen' => $resumen,
            'importacion_repetida' => $resumen['ya_inscritos'] > 0,
            'aviso_repetida' => 'La importación repetida fue enviada a la central de riesgos.',
        ], 201);
    }

    // ---------------------------------------------------------------------

    // Revisa cada fila: limpia los datos, valida el formato, busca la carrera y detecta
    // repetidos dentro del archivo y estudiantes ya registrados (duplicados).
    private function revisar(array $filas, Examen $examen): array
    {
        $carreras = Carrera::where('activo', true)->get();
        $porNombre = [];
        foreach ($carreras as $c) {
            $porNombre[self::clave($c->nombre)] = $c;
            $porNombre[self::clave($c->codigo)] = $c;
        }

        // Datos ya registrados (tambien los estudiantes eliminados, que se conservan).
        $existentes = Estudiante::query()->get(['id', 'codigo_universitario', 'documento_identidad', 'correo_institucional', 'nombre_completo', 'activo']);
        $activos = $existentes->pluck('activo', 'id');
        $inscritos = InscripcionExamen::where('examen_id', $examen->id)->pluck('estudiante_id')->flip();
        $porCodigo = $porDocumento = $porCorreo = $porNombreCompleto = [];
        foreach ($existentes as $e) {
            $porCodigo[mb_strtolower(trim((string) $e->codigo_universitario))] = $e->id;
            $doc = self::numeroDocumento((string) $e->documento_identidad);
            if ($doc !== '') {
                $porDocumento[$doc] = $e->id;
            }
            $porCorreo[mb_strtolower(trim((string) $e->correo_institucional))] = $e->id;
            $porNombreCompleto[self::normalizar((string) $e->nombre_completo)] = $e->id;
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

            if ($f['documento_identidad'] === '') {
                $err[] = 'El campo Documento de identidad es obligatorio.';
            } elseif (mb_strlen($f['documento_identidad']) > 20) {
                $err[] = 'El campo Documento de identidad tiene un límite de 20 caracteres.';
            } elseif (self::numeroDocumento($f['documento_identidad']) === '') {
                $err[] = 'El campo Documento de identidad no es válido.';
            }

            foreach (['nombres' => 'Nombres', 'apellidos' => 'Apellidos'] as $campo => $etiqueta) {
                if ($f[$campo] === '') {
                    $err[] = "El campo {$etiqueta} es obligatorio.";
                } elseif (! preg_match('/^[\pL\s]+$/u', $f[$campo])) {
                    $err[] = 'Los '.mb_strtolower($etiqueta).' solo contienen letras.';
                } elseif (mb_strlen($f[$campo]) > 50) {
                    $err[] = "El campo {$etiqueta} tiene un límite de 50 caracteres.";
                }
            }

            if ($f['correo_institucional'] === '') {
                $err[] = 'El campo Correo institucional es obligatorio.';
            } elseif (! preg_match('/^[0-9]+@est\.umss\.edu$/', $f['correo_institucional'])
                || mb_strlen($f['correo_institucional']) > 100
                || ($f['codigo_universitario'] !== '' && $f['correo_institucional'] !== mb_strtolower($f['codigo_universitario']).'@est.umss.edu')) {
                $err[] = 'El correo institucional no es válido: debe ser CódigoUniversitario@est.umss.edu.';
            }

            if ($f['carrera'] === '') {
                $err[] = 'El campo Carrera es obligatorio.';
            } elseif (! isset($porNombre[self::clave($f['carrera'])])) {
                $err[] = 'La carrera "'.$f['carrera'].'" no existe en el sistema.';
            } else {
                $f['carrera_id'] = $porNombre[self::clave($f['carrera'])]->id;
            }

            // Datos repetidos dentro del mismo archivo: es un error del Excel.
            $claves = [
                'codigo' => [mb_strtolower($f['codigo_universitario']), 'El código universitario'],
                'documento' => [self::numeroDocumento($f['documento_identidad']), 'El documento de identidad'],
                'correo' => [$f['correo_institucional'], 'El correo institucional'],
                'nombre' => [self::normalizar($f['nombres'].' '.$f['apellidos']), 'El estudiante con estos nombres y apellidos'],
            ];
            foreach ($claves as $tipo => [$valor, $texto]) {
                if ($valor === '' || $valor === ' ') {
                    continue;
                }
                if (isset($vistos[$tipo][$valor])) {
                    $err[] = "{$texto} está repetido en la fila {$vistos[$tipo][$valor]} del archivo.";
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
                $idDoc = $porDocumento[self::numeroDocumento($f['documento_identidad'])] ?? null;
                $idCorreo = $porCorreo[$f['correo_institucional']] ?? null;
                $idNom = $porNombreCompleto[self::normalizar($f['nombres'].' '.$f['apellidos'])] ?? null;
                $ids = array_values(array_unique(array_filter([$idCod, $idDoc, $idCorreo, $idNom])));

                if ($ids) {
                    $id = $idCod ?? $idDoc ?? $idCorreo ?? $idNom;
                    $f['estudiante_existente_id'] = $id;
                    $mismo = count($ids) === 1 && $idCod && $idDoc === $idCod && $idCorreo === $idCod && $idNom === $idCod;

                    if ($mismo && ($activos[$id] ?? false)) {
                        $f['estado_existente'] = isset($inscritos[$id]) ? 'inscrito' : 'existente';
                    } elseif ($mismo) {
                        $f['duplicado'][] = 'El estudiante fue eliminado del sistema.';
                    } else {
                        if ($idCod && $idDoc !== $idCod) {
                            $f['duplicado'][] = 'El código universitario ya está registrado con otro documento de identidad.';
                        }
                        if ($idCod && $idNom !== $idCod) {
                            $f['duplicado'][] = 'El código universitario ya está registrado con otros nombres y apellidos.';
                        }
                        if ($idDoc && $idDoc !== $idCod) {
                            $f['duplicado'][] = 'El documento de identidad ya pertenece a otro estudiante registrado.';
                        }
                        if ($idCorreo && $idCorreo !== $idCod) {
                            $f['duplicado'][] = 'El correo institucional ya pertenece a otro estudiante registrado.';
                        }
                        if ($idNom && $idNom !== $idCod) {
                            $f['duplicado'][] = 'Ya existe otro estudiante registrado con estos nombres y apellidos.';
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

    private function tipoInscripcionRepetida(): int
    {
        return TipoIncidencia::firstOrCreate(
            ['codigo' => self::TIPO_INSCRIPCION_REPETIDA],
            ['descripcion' => 'Importación repetida de la lista de estudiantes']
        )->id;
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
