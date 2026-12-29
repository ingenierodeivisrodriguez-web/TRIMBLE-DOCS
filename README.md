# Extensiones para Trimble Connect

Este repositorio es una sola app Next.js (desplegada en Vercel) que contiene
**dos extensiones de proyecto, una extensión del visor 3D y una que funciona en
ambos lugares** para Trimble Connect:

| Extensión | Dónde aparece | Página que se embebe | Manifiesto |
|---|---|---|---|
| **Resumen Archivos** — estadísticas de los documentos del proyecto | Menú lateral del proyecto | `/extension` | `/manifest.json` |
| **Validación** — valida la nomenclatura de los archivos contra reglas configurables | Menú lateral del proyecto | `/validacion` | `/manifest-validacion.json` |
| **Gráficos de Modelos** — gráficos con los datos de los modelos 3D cargados | Panel de extensiones del visor 3D | `/graficos` | `/manifest-graficos.json` |
| **Propiedades** — atributos propios asignados por IFCGUID a los elementos de los modelos | Menú lateral del proyecto (catálogo) **y** panel del visor 3D (asignación) | `/propiedades` | `/manifest-propiedades.json` |
| **Presupuesto** — presupuesto con catálogos de insumos y partidas (APU) bajo OmniClass, asociado a los modelos por IFCGUID | Menú lateral del proyecto (presupuesto) **y** panel del visor 3D (asociar elementos) | `/presupuesto` | `/manifest-presupuesto.json` |
| **Manuales** — los manuales de la empresa, leídos desde la carpeta de MANAGER PROJECT para las personas que autorice su administrador | Menú lateral del proyecto | `/manuales` | `/manifest-manuales.json` |
| **Compras y Contratación** — abastecimiento a partir de los insumos del presupuesto, con accesos por rol y auditoría (primera fase: accesos) | Menú lateral del proyecto | `/compras` | `/manifest-compras.json` |
| **Control de Obra** — control de cantidades, costos, avance y calidad ligado a los modelos 3D, multiempresa con licencias, roles y bitácora (fase 3: base comercial) | Menú lateral del proyecto | `/control-obra` | `/manifest-control-obra.json` |
| **Requisitos BIM (LOIN)** — qué se modela, con qué detalle y con qué información por disciplina y etapa, y (fases siguientes) la auditoría de los modelos contra eso | Menú lateral del proyecto (requisitos y matriz) **y** panel del visor 3D (asociación con los modelos) | `/loin` | `/manifest-loin.json` |
| **Realidad aumentada** — modelos BIM preparados para verlos desde el celular a escala real, fijos en el punto de un QR (preparar el modelo, crear los QR, verlo en el celular con cortes, transparencia y colorear; guía en `/ra/guia`) | Menú lateral del proyecto (modelos preparados) **y** panel del visor 3D (preparar) | `/ra` | `/manifest-ra.json` |
| **Publicar entre proyectos** — publicar documentos y carpetas en otro proyecto (carpeta de recepción por proyecto, versiones nuevas copiadas al abrir, cambios del destino nunca pisados, actividad) | Menú lateral del proyecto | `/publicar` | `/manifest-publicar.json` |
| **Inspección 360°** — puntos de captura de fotos 360° ubicados en el modelo (código, torre, piso, unidad, espacio, zona, coordenadas), sus fotos por fecha, guardadas en la carpeta «Inspección 360» del CDE, y los elementos del modelo (IFCGUID) que ve cada punto | Menú lateral del proyecto (niveles, puntos, acciones, seguimiento y configuración) **y** panel del visor 3D | `/inspeccion-360` y `/inspeccion-360/visor` | `/manifest-inspeccion-360.json` y `/manifest-inspeccion-360-visor.json` |
| **Flujo de aprobación** — revisión y aprobación de entregables por flujos con título o hito, y copia de lo aprobado a la carpeta destino (fases 0 a 5 en código: configuración, registro, aprobar y rechazar con avisos, copia al destino, trazabilidad y PDF; desde el 06-11-2026 todo en una sola pantalla con panel de detalles, fecha de vencimiento, notas y comentarios; desde el 09-11-2026 quien crea el flujo marca sus archivos y elige el responsable de cada paso, sin carpeta destino, y al aprobar el último paso el responsable decide si pone la versión en una carpeta donde tenga permiso; falta la prueba completa en Trimble real) | Menú lateral del proyecto | `/flujo-aprobacion` | `/manifest-flujo-aprobacion.json` |

Además, **`/bim-apps`** es la página web pública del negocio ("BIM Apps para
Trimble Connect"): presenta Manuales y sus planes (leídos de la venta en
línea), cómo comprar, los medios de pago y el contacto, con sus
[términos y condiciones](app/bim-apps/terminos/page.tsx) y su
[política de tratamiento de datos (Ley 1581)](app/bim-apps/privacidad/page.tsx).
Es la "Página web" que piden Wompi y Mercado Pago. Los datos del
responsable están en [`lib/sitio/negocio.ts`](lib/sitio/negocio.ts).

Las dos extensiones de proyecto comparten la conexión con Trimble Connect
([`components/ExtensionShell.tsx`](components/ExtensionShell.tsx)), el acceso a
la API REST ([`lib/trimbleApi.ts`](lib/trimbleApi.ts)) y el recorrido
recursivo de carpetas ([`lib/walkProjectTree.ts`](lib/walkProjectTree.ts) +
[`lib/cache.ts`](lib/cache.ts)). "Gráficos de Modelos" es independiente: no usa
la API REST ni el backend, lee directamente del visor 3D. "Propiedades" usa
el visor para la selección y su propia base de datos (Supabase) para los valores.

- [Resumen Archivos](#resumen-archivos)
  - [Estructura de Carpetas (pestaña)](#estructura-de-carpetas-pestaña)
  - [Auditoría de Permisos (pestaña)](#auditoría-de-permisos-pestaña)
- [Validación](#validación)
- [Gráficos de Modelos (visor 3D)](#gráficos-de-modelos-visor-3d)
- [Propiedades (proyecto + visor 3D)](#propiedades-proyecto--visor-3d)
- [Presupuesto (proyecto + visor 3D)](#presupuesto-proyecto--visor-3d)
- [Manuales (proyecto)](#manuales-proyecto)
- [Compras y Contratación (proyecto)](#compras-y-contratación-proyecto)
- [Control de Obra (proyecto)](#control-de-obra-proyecto)
- [Requisitos BIM (LOIN) (proyecto)](#requisitos-bim-loin-proyecto)
- [Realidad aumentada con QR (en construcción)](#realidad-aumentada-con-qr-en-construcción)
- [Publicar entre proyectos (proyecto)](#publicar-entre-proyectos-proyecto)
- [Inspección 360° (visor 3D)](#inspección-360-visor-3d)
- [Cómo funciona (común a ambas extensiones)](#cómo-funciona-común-a-ambas-extensiones)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Configurar y desplegar en Vercel](#configurar-y-desplegar-en-vercel)
- [Registrar las extensiones en Trimble Connect](#registrar-las-extensiones-en-trimble-connect)

---

## Resumen Archivos

Extension de proyecto para Trimble Connect que agrega un panel "Resumen Archivos"
al menu lateral. Al abrirlo, recorre recursivamente todas las carpetas del
proyecto activo, agrupa los documentos por tipo (extension) y muestra:

- Tarjetas resumen: total de archivos, tipos distintos, tamano total ocupado.
- Grafico de dona: cantidad de archivos por tipo (top tipos + "Otros").
- Grafico de barras: tamano ocupado por tipo (top tipos + "Otros").
- Linea de tiempo del crecimiento acumulado de documentos, con vista semanal y
  mensual, desde la fecha del documento mas antiguo hasta hoy.
- Al hacer clic en cualquier tipo (o en "Otros"), una tabla con el detalle de
  esos archivos: nombre, carpeta, tamano, quien lo subio, fecha y version, con
  busqueda, orden por columna, paginacion y un boton "Abrir" al visor de
  Trimble Connect.
- Boton "Cargados en los ultimos 7 / 15 / 30 dias".

El panel tiene tres pestañas arriba: **Resumen** (lo anterior),
**Estructura de Carpetas** y **Auditoría de Permisos**.

### Estructura de Carpetas (pestaña)

Árbol jerárquico (tipo EDT/WBS) de todas las carpetas y archivos del
proyecto, construido a partir de **los mismos datos** que ya recorre y
cachea el dashboard "Resumen" (`lib/cache.ts` + `lib/walkProjectTree.ts`) —
no hay un segundo recorrido, así que los conteos de archivos siempre
coinciden entre ambas pestañas, y si "Resumen" ya cargó, abrir esta pestaña
es prácticamente instantáneo. El árbol completo (carpetas + archivos, ya
anidado y con conteos recursivos) se construye del lado del servidor en
[`lib/folderTree.ts`](lib/folderTree.ts) (`buildTree`, cubierto por
`lib/folderTree.test.ts`) y se sirve en una sola respuesta desde
[`/api/tree`](app/api/tree/route.ts), que sigue el mismo contrato `202` +
progreso que `/api/summary` mientras el recorrido no ha terminado.

- **Carga diferida real**: como el árbol completo ya viaja en un solo JSON
  (barato: es la misma data que "Resumen" ya tiene cacheada), la "carga
  diferida" se aplica donde de verdad importa para el rendimiento — el
  **renderizado**. El árbol abre con solo el primer nivel visible (nada
  expandido), cada carpeta se expande/contrae individualmente, y las filas
  se pintan con `react-window` (lista virtualizada): con miles de nodos
  expandidos solo se montan en el DOM las filas realmente visibles.
- **Conteo por carpeta**: recursivo (carpeta + todas sus subcarpetas),
  mostrado junto al nombre ("124 archivos en total").
- **Color por nivel**: Nivel 1 (carpetas raíz del proyecto) a Nivel 6, cada
  uno con un color fijo; Nivel 7 en adelante comparte un único color
  adicional. Paleta y asignación en `lib/folderTree.ts`
  (`LEVEL_COLORS` / `colorForLevel`). Leyenda fija arriba del árbol.
- **Buscador**: por nombre de carpeta o archivo, insensible a
  mayúsculas/acentos (`normalizeForSearch` en `lib/folderTree.ts`), busca en
  todo el árbol (no solo lo expandido). Con una sola coincidencia, expande
  el camino y hace scroll hasta ella; con varias, muestra una lista para
  elegir.
- **Persistencia del expand/collapse**: solo en `localStorage` del
  navegador, con clave por proyecto (`lib/folderTreeClient.ts`) — nunca se
  manda al backend ni se comparte entre usuarios.
- **Permisos por carpeta**: el ícono 👤 de cada carpeta abre un panel lateral
  con quién tiene acceso, su nivel (`READ`, `FULL_ACCESS`, `NO_ACCESS` — la
  terminología exacta de la API) y si el permiso es directo o heredado (y de
  qué carpeta). Ver la sección siguiente para el detalle de cómo se resuelve
  esto contra la API de Trimble Connect.

  **Endpoint confirmado contra la documentación vigente**
  (https://developer.trimble.com/docs/connect/tools/api/core, OpenAPI del
  Core API — sección Folders), y verificado con una llamada real (Postman,
  token OAuth de Authorization Code) contra un proyecto de producción:
  `GET /folders/fs/{folderId}/permissions?fields=inherited` devuelve, en una
  sola respuesta, los permisos directos y heredados ya separados:
  ```json
  {
    "directPermissions": { "acl": { "READ": ["users:...", "tc-groups:..."] }, "inheritance": false },
    "inheritedPermissions": { "acl": {} }
  }
  ```
  (La documentación no deja claro este anidado; se confirmó empíricamente
  porque la respuesta real no coincidía con el esquema documentado.) Por eso
  `lib/permissions.ts`:
  1. Pide el permiso de la carpeta con una sola llamada (`directPermissions`
     + `inheritedPermissions`, sin necesidad de diffear dos respuestas).
  2. Trimble ya distingue directo de heredado; lo único que la API no dice es
     de qué carpeta ancestro viene cada entrada heredada. Para eso se sube
     por la cadena de carpetas ancestras (que el frontend ya conoce, por
     venir del árbol que renderizó — no hay que volver a resolverla) pidiendo
     el `directPermissions.acl` de cada una, y se usa la más cercana que
     contenga ese mismo usuario/grupo como "carpeta de origen". Si no se
     encuentra (caso raro), se muestra igual como "Heredado" sin carpeta de
     origen.
  3. Los identificadores `users:{id}` / `tc-groups:{id}` (y el grupo virtual
     `tc-groups:*`, "todos los miembros") se resuelven a nombre/correo con
     `GET /projects/{projectId}/users` y `GET /groups?projectId=...`,
     cacheados 5 minutos en memoria por proyecto.

### Auditoría de Permisos (pestaña)

Vista pensada para gerencia/dirección: en lugar de revisar carpeta por
carpeta con el panel 👤, recorre **todo el proyecto de una vez** y muestra
solo las carpetas que tienen algún permiso puesto directamente sobre ellas
(no heredado) — la gran mayoría de las carpetas no tiene ninguno y hereda
limpio, así que quedan fuera del reporte para no generar ruido.

- Se ejecuta **bajo demanda** con el botón "Ejecutar auditoría" (no corre
  sola al abrir la pestaña): revisar permisos cuesta una llamada a la API de
  Trimble por carpeta, así que en proyectos grandes puede tardar. Reutiliza
  el mismo recorrido de carpetas cacheado que "Resumen" y "Estructura de
  Carpetas" (`lib/cache.ts`), y solo paga el costo adicional de la propia
  revisión de permisos.
- Tres señales, cada una con su propia tarjeta-filtro:
  - **Abiertas a todo el proyecto**: la carpeta tiene un permiso directo para
    `tc-groups:*` ("todos los miembros del proyecto").
  - **Control total directo a una persona**: `FULL_ACCESS` otorgado
    directamente a un usuario (no a un grupo) — acceso que depende de que
    alguien recuerde revocarlo manualmente si esa persona cambia de rol o
    sale del proyecto, en vez de gestionarse por grupo.
  - **Herencia desactivada**: la propia carpeta reporta `inheritance: false`
    (ver la sección anterior) — un punto donde alguien rompió deliberadamente
    la herencia normal de la estructura.
- Cada carpeta se puede expandir para ver el detalle completo de sus
  permisos directos (igual que el panel 👤, pero sin necesidad de abrirlo
  carpeta por carpeta).
- Igual que "Estructura de Carpetas", el recorrido de permisos es resumible
  (`lib/permissionAudit.ts`, worker-pool de 16 + presupuesto de 8s por
  invocación — mismo patrón que `lib/walkProjectTree.ts`), así que proyectos
  con miles de carpetas se auditan en varias llamadas cortas en vez de una
  sola que arriesgue el límite de tiempo de la función serverless.
- Alcance actual: **un proyecto a la vez** (el que está abierto en la
  extensión). Una vista de portafolio con varios proyectos a la vez, o un
  envío automático/periódico por correo, quedan fuera de este primer
  alcance.

---

## Validación

Extensión que valida **el nombre de los archivos** del proyecto contra reglas
de nomenclatura que define el propio administrador (no hay un estándar fijo:
la herramienta es configurable). Solo mira el nombre del archivo; no valida
metadatos ni propiedades personalizadas de Trimble Connect.

Tiene tres pestañas: **Resultados**, **Duplicados** y **Configuración**, y un
botón **Analizar** siempre visible arriba a la derecha. Un solo clic en
**Analizar** recorre el proyecto una vez y alimenta las dos primeras
pestañas: la comprobación de nomenclatura (Resultados) necesita una plantilla
guardada, pero la de **Duplicados** no necesita ninguna configuración, así
que el botón nunca está bloqueado - si no hay plantillas guardadas solo se
buscan duplicados.

### Pantalla de Configuración

Hay exactamente **dos plantillas fijas**: «Información Gráfica» e «Información
No Gráfica». Para cada una:

1. **Extensiones asignadas** (por ejemplo `rvt, dwg, ifc` para Gráfica y
   `docx, xlsx, pdf` para No Gráfica). Se escriben separadas por coma/espacio y
   quedan como «chips». Una extensión solo puede estar en una plantilla; si
   intentas agregar una que ya está en la otra, se ofrece **«Moverla a…»**.
   Las extensiones que no estén en ninguna plantilla se listan como
   **«Sin clasificar / Requiere revisión»**.
   - Si asignas **`pdf` a «Información Gráfica»** aparece una **advertencia
     visual no bloqueante** (por convención de la empresa el PDF nunca se
     considera información gráfica). Puedes dejarlo y guardar igual, o quitarlo
     con el botón del aviso.
2. **Campos del nombre** (sin la extensión), en orden. Cada campo tiene:
   - **Nombre** descriptivo (p. ej. «Proyecto»).
   - **Tipo de regla**:
     - *Código fijo*: debe ser exactamente un valor (p. ej. `ODR`).
     - *Lista de valores permitidos*: debe coincidir con uno de la lista
       (p. ej. `ARQ, EST, INS, MEC`).
     - *Texto libre*: cualquier texto hasta N caracteres.
     - *Número*: solo dígitos, con una cantidad exacta de caracteres.
   - **Obligatorio u opcional**.
   - Se pueden **agregar, quitar y reordenar** (↑ ↓).
   - **Máximo un campo de texto libre por plantilla.** Si intentas elegir
     «Texto libre» en un segundo campo, el formulario no lo permite y explica
     por qué: el analizador ubica los campos de longitud conocida desde ambos
     extremos del nombre y le asigna al único campo de texto libre lo que queda
     en el medio; con dos campos de longitud variable no habría forma
     determinista de saber dónde termina uno y empieza el otro.
3. **Separador entre cada par de campos, independiente** (p. ej. `-` entre el
   campo 1 y el 2, pero `_` entre el 2 y el 3). Son posicionales: al reordenar
   campos, los separadores se quedan en su lugar.
4. **Vista previa en vivo** del nombre resultante (campos en azul, separadores
   en ámbar, campos opcionales con borde punteado).

Debajo hay un **Probador de nombres**: escribes o pegas nombres de archivo (con
extensión, uno por línea) y ves al instante si cada uno es CONFORME, NO
CONFORME o SIN CLASIFICAR, cómo se partió en campos (con colores) y los motivos
específicos. **Evalúa la configuración que estás editando, aunque todavía no
esté guardada**, así puedes comprobar una regla antes de guardarla.

El botón **Guardar configuración** valida el formulario (campos con nombre,
valores en las reglas, separadores no vacíos, etc.) y muestra qué corregir.

### Cómo se guarda y se recupera la configuración por proyecto

- Se guarda en **Supabase** (Postgres, tabla `validacion_config`) o, si no hay
  Supabase conectado, en **Upstash Redis** (la integración de Redis del
  Marketplace de Vercel, que reemplazó a Vercel KV), como **un valor JSON por
  proyecto de Trimble Connect**: la clave es el ID del proyecto (`project_id` en
  Supabase, `validacion:config:{projectId}` en Redis).
- Como la clave es el ID del proyecto, la configuración **persiste entre
  sesiones y la comparten todos los usuarios de ese proyecto**; cada proyecto
  tiene la suya.
- Al abrir la extensión, se lee con `GET /api/validacion/config?projectId=…`; al
  guardar, se envía con `PUT` a la misma ruta. El servidor la vuelve a validar
  (nunca confía en el navegador) y le pone la marca `updatedAt`.
- Las rutas exigen el access token de Trimble Connect **y comprueban que ese
  usuario sea miembro del proyecto** (`GET /projects/me`), así nadie puede leer
  o pisar la configuración de un proyecto solo conociendo su ID. No se
  restringe por rol: se asume que quien abre la pantalla de configuración tiene
  permiso.
- Sin la base de datos conectada, en producción las rutas responden 503 con un
  mensaje claro (no se pierde nada en silencio). Solo en `npm run dev` hay un
  respaldo en memoria para poder desarrollar sin base de datos.

### Análisis (bajo demanda)

Solo se ejecuta cuando el usuario pulsa **Analizar**; nunca automático ni
programado.

1. Obtiene el proyecto activo por el Workspace API.
2. Recorre recursivamente todas las carpetas (todas las profundidades) usando
   solo los metadatos de la versión más reciente de cada archivo. El botón
   descarta el caché del recorrido para ver el proyecto tal como está *ahora*.
   Con proyectos grandes muestra el progreso («N archivos encontrados…»).
3. Asigna cada archivo a su plantilla por extensión (o «Sin clasificar»).
4. Compara el nombre (sin extensión) contra los campos y separadores de esa
   plantilla. Si cumple todo, es **CONFORME**; si no, **NO CONFORME** con el
   campo y el motivo específico, por ejemplo:
   - `Disciplina: se encontró 'XYZ', no está en la lista de códigos permitidos [ARQ, EST, INS, MEC]`
   - `Falta el campo Descripción`
   - `Separador incorrecto entre el campo 2 (Disciplina) y el campo 3 (Descripción): se esperaba '_' y se encontró '-'`
   - `Número: se encontró '01'; debe tener exactamente 3 dígitos (tiene 2)`

Reglas del analizador (ver [`lib/validacion/matcher.ts`](lib/validacion/matcher.ts)):

- Los códigos fijos y las listas se comparan **exactamente, distinguiendo
  mayúsculas y minúsculas** (`arq` no es `ARQ`; el mensaje lo aclara).
- El texto libre puede contener el separador (`SAT_ARQ_Detalles_de_obra` es
  válido), pero no puede empezar ni terminar con el separador adyacente
  (separador duplicado) ni pasar de la longitud máxima.
- Un **campo opcional** ausente hace que también se omita el separador que
  lo sigue. Ojo: si el valor de un opcional no está en su lista pero cabe en el
  texto libre siguiente, el nombre puede quedar conforme (el texto libre acepta
  cualquier cosa).
- Implementación: búsqueda de costo mínimo (programación dinámica) sobre el
  nombre; costo 0 = conforme, y el análisis de menor costo da el diagnóstico
  más plausible. Con un único campo de texto libre equivale a anclar los campos
  exactos desde ambos extremos y darle al texto libre lo que sobra. Analiza
  9.000 archivos en ~150 ms.

Con la configuración de ejemplo del enunciado (No Gráfica: `docx, xlsx, pdf`;
Proyecto ∈ [SAT, ODR, NDB] `_` Disciplina ∈ [ARQ, EST, INS, MEC] `_`
Descripción texto ≤ 40):

| Archivo | Resultado |
|---|---|
| `SAT_ARQ_DetallesCarpinteriaMecanica.pdf` | CONFORME |
| `SAT-ARQ-DetallesCarpinteria.pdf` | NO CONFORME (separador: se esperaba `_` y se usó `-`) |
| `SAT_XYZ_Detalles.pdf` | NO CONFORME en Disciplina (`XYZ` no está en la lista) |

Estos tres casos y otros (campos faltantes, longitudes, números, opcionales,
texto en el medio…) están cubiertos por pruebas automáticas: `npm test`.

### Resultados (dashboard interactivo)

- **Tarjetas**: cumplimiento general, Información Gráfica, Información No
  Gráfica y Sin clasificar. El porcentaje es *conformes ÷ archivos con
  plantilla*; los «Sin clasificar» no entran en el porcentaje (se muestran
  aparte). **Las tarjetas son clicables** y filtran la tabla.
- **Gráficos clicables**: dona «Estado de los archivos» (clic en una porción
  para ver esos archivos) y «Campos que más fallan» (clic en una barra para
  filtrar por ese campo).
- **Tabla** de archivos **no conformes** (archivo, carpeta, plantilla aplicada,
  campo(s) que fallaron, motivo específico, «Abrir» al visor de Trimble
  Connect) con paginación, **búsqueda mientras escribes** y filtros con «chips»
  que se pueden quitar. Otra pestaña lista los **Sin clasificar**, con las
  extensiones más frecuentes como botones para filtrar.
- **Exportar a Excel (.xlsx) o CSV** lo que se está viendo (respeta los
  filtros; el botón muestra cuántas filas exporta). El CSV lleva BOM UTF-8 y
  neutraliza celdas que empiecen con `= + - @` (inyección de fórmulas).

### Duplicados

Archivos con **el mismo nombre (incluida la extensión) en distintas
carpetas** - el típico "¿cuál de las dos es la vigente?" de los proyectos de
construcción. Es independiente de la configuración de nomenclatura: funciona
aunque no haya ninguna plantilla guardada, y usa el mismo recorrido de
carpetas que Resultados (un clic en **Analizar** llena ambas pestañas sin
recorrer el proyecto dos veces).

- **Agrupación**: por nombre completo exacto, sin distinguir mayúsculas de
  minúsculas (`Planta-01.pdf` y `planta-01.PDF` cuentan como el mismo
  archivo). Como una carpeta no puede tener dos archivos con el mismo nombre
  en Trimble Connect, todo grupo con más de una copia está necesariamente
  repartido en carpetas distintas. Dos archivos con el mismo nombre pero
  distinta extensión (`Planta-01.pdf` y `Planta-01.dwg`) no se agrupan: son
  formatos distintos del mismo plano, no el mismo archivo duplicado.
- **Tarjetas**: total de archivos duplicados y grupos de nombres repetidos.
- **Gráfico** de extensiones con más duplicados, clicable para filtrar.
- Cada grupo se muestra como una tarjeta con **todas sus copias** (carpeta,
  fecha de modificación, tamaño, quién la subió y un enlace **Abrir** al
  visor de Trimble Connect), ordenadas de la más reciente a la más antigua.
- **"Probable vigente"**: una sugerencia, no una regla - se marca únicamente
  la copia cuya fecha de modificación es *inequívocamente* la más reciente
  del grupo; si dos copias empatan en la fecha más reciente, no se marca
  ninguna (los datos no alcanzan para decidir). El equipo sigue siendo quien
  decide cuál conservar.
- **Búsqueda** por nombre o carpeta y **exportación a Excel/CSV** (una fila
  por copia) con los mismos filtros aplicados.

---

## Gráficos de Modelos (visor 3D)

Extensión **del visor 3D** (no del proyecto): aparece en el panel de
extensiones del visor, no en el menú lateral. Construye gráficos con los
datos (propiedades) de los objetos de los modelos cargados en el visor.

1. **Modelos en el visor**: lista los modelos cargados y revisa una muestra
   de ~40 objetos de cada uno para marcarlo **"Con datos · N objetos"** o
   **"Sin datos"** (p. ej. nubes de puntos). Solo los que tienen datos se
   pueden marcar. Debajo aparecen los modelos del proyecto que no están
   cargados, con un botón **Cargar** que los abre en el visor. La lista se
   actualiza sola cuando se carga o descarga un modelo en el visor.
2. **Selección de uno o varios modelos**: al marcar un modelo se leen las
   propiedades de todos sus objetos (con barra de progreso). Se guardan en
   memoria mientras el panel está abierto, así que desmarcarlo y volver a
   marcarlo es instantáneo.
3. **Tres gráficos en blanco**: barras verticales, barras horizontales y
   circular.
4. **Datos en común**: con los modelos marcados aparecen los datos que
   **todos** comparten: los generales (Modelo, Clase, Nombre, Tipo) y cada
   propiedad, identificada como `Grupo · Propiedad` para que no se confundan
   dos propiedades con el mismo nombre en grupos distintos. Los de texto
   llevan `Aa`, los numéricos `#` (con su unidad) y las fechas 📅. Hay un
   buscador, y el panel queda fijo arriba al hacer scroll (con un botón
   **Ocultar** para que no tape los gráficos).
5. **Arrastrar y soltar**: cada gráfico tiene dos casillas:
   - **Categorías**: el dato cuyos valores forman las barras o porciones
     (tipo, material, estado...).
   - **Valor**: "Cantidad de objetos" (por defecto) o la **suma** de un dato
     numérico (longitud, área, volumen, peso...).

   Si sueltas un dato sobre el gráfico (no sobre una casilla), el de texto
   va a Categorías y el numérico a Valor. Si todavía no hay categorías, se
   usa "Modelo", útil para comparar varios modelos. Cada casilla tiene
   también un selector para quien no pueda arrastrar (pantalla táctil o
   teclado).
6. **Gráficos con los datos**: se construyen al instante y muestran todas
   las categorías: hasta 50 en barras verticales, en el circular y en el
   comparativo, y hasta 100 en barras horizontales. Si no caben en la
   tarjeta, las barras se desplazan (de lado las verticales y el
   comparativo, hacia abajo las horizontales) y la leyenda del circular
   también. Solo pasado ese límite las menores se agrupan en "Otros". La
   leyenda del circular sigue el orden de las porciones, con el porcentaje
   de cada una, y un clic en ella selecciona como la porción. Cada gráfico
   tiene **Ver tabla** con todas las categorías, y un pie con cuántos
   objetos tienen esos datos.
7. **Segmentadores (filtros)**: arrastra un dato de texto o de fecha al
   panel "Segmentadores" (o elígelo en "+ Agregar segmentador"). Aparece la
   lista de sus valores con casillas y cuántos objetos tiene cada uno, con
   **Todos** / **Ninguno** y buscador. Los tres gráficos muestran solo los
   objetos que pasan **todos** los segmentadores (se combinan con Y), y el
   panel indica "Los gráficos muestran X de Y objetos". Las fechas se
   filtran por mes. Un segmentador sobre un dato que los modelos marcados no
   comparten se conserva, pero no filtra mientras tanto.
8. **Clic en el gráfico → selección en el modelo 3D**: al hacer clic en una
   barra, porción o fila de la tabla se seleccionan en el visor los objetos
   de esa categoría (respetando los segmentadores). La barra queda
   resaltada y las demás atenuadas, y la tarjeta muestra "N objetos
   seleccionados en el visor · Quitar". Un segundo clic en la misma barra,
   o "Quitar", deselecciona exactamente esos objetos (`setSelection` con
   `"remove"`). En las barras verticales y horizontales vale toda la franja
   de la categoría, no solo la barra, para que las barras pequeñas también
   se puedan pulsar. "Otros" selecciona todos los objetos agrupados en él.
9. **Tipo de gráfico y comparativo A vs B**: el título de cada tarjeta es un
   selector de tipo: barras verticales, barras horizontales, circular o
   **Comparativo A vs B**. El comparativo agrega la casilla **Comparar por**
   (una fecha, que se compara **mes contra mes**, o un dato de texto como la
   fase o el nivel) y los selectores **Periodo A** y **Periodo B** con cada
   mes o valor y su cantidad de objetos. Por defecto propone los dos meses
   más recientes. Muestra barras agrupadas A (azul) y B (naranja) por
   categoría; la tabla incluye la diferencia B − A. Un clic en una barra
   selecciona en el visor los objetos de ese lado.

10. **Guardar vista e historial**: en la cabecera del panel "Datos en común"
    (fijo arriba), **💾 Guardar vista** guarda con un nombre los modelos
    marcados, los tres gráficos (tipo, categorías, valor, comparativo) y los
    segmentadores. **🕘 Vistas guardadas** muestra el historial (las más
    recientes primero, hasta 30), con fecha, cantidad de gráficos y modelos;
    **Abrir** lo restaura todo con un clic y ✕ lo borra. Los modelos se
    reconocen por archivo, no por versión, así que una vista sigue abriendo
    después de subir una versión nueva del modelo. Si la vista usa un modelo
    que no está cargado en el visor, lo avisa con un botón para cargarlo, y
    se marca solo al terminar de cargar.
    Las vistas se guardan **en este navegador, por proyecto** (`localStorage`):
    son personales, no se comparten con el equipo ni con otros equipos. Si el
    navegador bloquea el almacenamiento dentro del iframe de Trimble, la
    extensión lo avisa y las vistas duran solo mientras el panel esté abierto.
11. **🎨 Colorear**: cada gráfico tiene este botón. Pinta cada categoría con
    su propio color **en el gráfico y en el modelo 3D**, con el mismo color
    en ambos (`viewer.setObjectState(..., { color })`), y muestra la leyenda.
    Usa, en orden fijo, los 8 colores de la paleta validada para daltonismo.
    Con más categorías los colores **se repiten**, así todas las categorías y
    todos sus objetos quedan coloreados (p. ej. muros por nivel con 19
    niveles: los 19 niveles con color, ninguno en gris), igual en barras
    verticales, horizontales y circular. Un color nunca se repite entre
    categorías vecinas: ni entre barras o porciones contiguas (incluidas la
    última y la primera del circular), ni entre categorías consecutivas por
    nombre en orden natural ("Nivel 2" antes que "Nivel 10"), para que dos
    niveles seguidos se distingan en el modelo aunque el gráfico los ordene
    por valor (`assignColors` en `lib/graficos/colors.ts`). En barras, la
    leyenda lista juntas las categorías de cada color ("Nivel 1, Nivel 9");
    en el circular, la leyenda da el color de cada porción. Las categorías
    que comparten color se pintan en una sola llamada al visor (máximo 8).
    En el comparativo se pintan todos los objetos del periodo A en azul y
    los del B en naranja (de todas las categorías); los objetos de otros
    periodos conservan su color. Solo un gráfico colorea el modelo a la vez: activarlo en otro
    quita los colores del anterior. Si cambian los datos, los filtros o el
    gráfico, los colores del modelo se actualizan solos. Al desactivarlo se
    restauran exactamente los objetos pintados (`color: "reset"`); los demás
    objetos nunca se tocan. Si se cierra el panel con colores activos,
    quedan en el modelo hasta "Restablecer modelo" en Trimble Connect.
12. **📄 Exportar PDF (informe ejecutivo)**: primero abre un pequeño
    formulario con **título del informe**, **empresa**, **elaborado por**
    (prellenado con el usuario de Trimble Connect, vía `user.getUser()`) y
    **logo de la empresa** (PNG o JPG; se reduce a un tamaño liviano).
    El formulario se recuerda en este navegador, así que solo se llena una
    vez. Luego genera en el navegador (con `jspdf`, que se carga solo al
    exportar) un informe A4 corporativo:
    - **Portada**: banda con el logo y la empresa, título, proyecto, una
      imagen del modelo con sus colores originales y la ficha del documento
      (proyecto, fecha de emisión, elaborado por, empresa, modelos, fuente).
    - **Resumen ejecutivo**: cuatro indicadores (objetos analizados, modelos,
      gráficos, filtros activos), **hallazgos clave** redactados
      automáticamente para cada gráfico, alcance del análisis (modelos y
      filtros) y contenido con números de página.
    - **Una sección por gráfico**: hallazgos destacados, el gráfico y el
      **modelo 3D coloreado según ese gráfico** lado a lado, y una tabla con
      encabezado de color, **% del total** y **fila de totales**. En el
      comparativo, la tabla trae A, B, diferencia y variación %.
    - **Notas metodológicas** (fuente, unidades, agrupaciones, filtros) y
      **control del documento**, con casillas para Elaborado, Revisado y
      Aprobado (firma y fecha).
    - Encabezado con el logo y el título, y pie con la empresa,
      "Confidencial", la fecha y el número de página en todas las páginas
      salvo la portada.

    Los hallazgos ([`lib/graficos/insights.ts`](lib/graficos/insights.ts),
    con pruebas) salen de los datos de cada gráfico. Cubren:
    - la categoría principal y su participación, o los empates cuando no hay
      una sola;
    - la concentración de las 3 principales;
    - en los meses, el pico, la tendencia y el promedio;
    - en el comparativo, el cambio total entre A y B, el mayor aumento, la
      mayor disminución y las categorías nuevas.

    Para las capturas, la extensión pinta el modelo gráfico por gráfico
    (`viewer.getSnapshot()`, con la cámara que el usuario tenga en ese
    momento) y al final lo deja como estaba. Las capturas se guardan en JPEG
    para que el archivo pese poco (unos 350 KB con tres gráficos y logo).
    Las cifras usan separador de miles siempre (9.470), para que las tablas
    se lean alineadas.
13. **Propiedades de las bibliotecas de Trimble Connect**: los valores que
    se asignan desde las **Bibliotecas de conjuntos de propiedades** (por
    ejemplo, "control construccion · está construido" = Verdadero/Falso,
    editados con el lápiz en el panel Propiedades del visor) no vienen en el
    archivo del modelo, así que el visor no los entrega con
    `getObjectProperties`. Viven en el servicio **Property Set** de Trimble
    Connect. En el panel "1. Modelos" está el recuadro **Bibliotecas de
    conjuntos de propiedades**:
    - **Buscar**: revisa los elementos **seleccionados en el visor** (o, si
      no hay selección, una muestra de 60 objetos de los modelos marcados)
      para descubrir qué bibliotecas usa el proyecto. El servicio no ofrece
      una forma pública de listar las bibliotecas de un proyecto, por eso se
      descubren a partir de un objeto que tenga valores. Lo más seguro es
      seleccionar un elemento que ya tenga la propiedad.
    - Luego carga **todos** los valores de esas bibliotecas y los une a los
      objetos por su IFC GUID (`viewer.convertToObjectIds`; enlace
      `frn:entity:<GUID>`, el mismo que usa el panel Propiedades de Trimble).
      Cada propiedad aparece como un dato más ("está construido — control
      construccion"), con su nombre traducido de la biblioteca, y sirve en
      gráficos, segmentadores, comparativo, Colorear, vistas guardadas y PDF.
      Verdadero/Falso se muestra como **Sí/No**.
    - Las bibliotecas encontradas **se recuerdan por proyecto** y se cargan
      solas la próxima vez. **Actualizar** relee los valores (si alguien los
      editó) y **Quitar** las olvida.
    - Para leer el servicio, la extensión pide el token del usuario (la
      primera vez Trimble Connect muestra su aviso de autorización) solo
      cuando se usan las bibliotecas. Las consultas pasan por la ruta
      [`/api/graficos/psets`](app/api/graficos/psets/route.ts), que resuelve
      la región del proyecto (`pset-api` en `/regions`) y solo permite las
      dos lecturas necesarias ([`lib/psetApi.ts`](lib/psetApi.ts)).
    - Si las bibliotecas tienen valores pero ninguno coincide con los objetos
      marcados, el recuadro muestra un ejemplo de enlace de cada lado para
      diagnosticar el formato.

    Además, una propiedad **del propio modelo** con Verdadero/Falso escrito
    como texto ("True", "FALSO"...) también se agrupa como Sí/No.
14. **Atributos de la app Propiedades**: los atributos del catálogo de
    [Propiedades](#propiedades-proyecto--visor-3d) (p. ej. "semana de
    instalacion", "ciclo de instalacion", "cumple calidad?", "costo real",
    "planificado") y los valores asignados a los elementos desde su panel
    del visor aparecen como datos más. Se pueden usar en gráficos,
    segmentadores, comparativo (una fecha como "semana de instalacion" se
    compara mes contra mes), Colorear, vistas guardadas y PDF. El tipo de
    cada atributo se respeta: número se suma, fecha se agrupa por mes, Sí/No
    y texto forman categorías. En el panel "1. Modelos", el recuadro
    **Atributos de Propiedades** indica cuántos atributos hay y cuántos
    objetos de los modelos marcados tienen valores:
    - Se cargan **solos** al marcar un modelo, sin buscar nada. **Actualizar**
      los relee, y también se releen al volver al panel si pasaron más de
      30 s, por si se asignaron valores mientras tanto.
    - Los valores se unen a los objetos por **IFCGUID**, con la misma regla
      del panel Propiedades: primero la propiedad de GUID del objeto (el
      "IfcGUID" de los modelos de Revit) y, si no la tiene, el id externo
      del visor convertido a los 22 caracteres de IFC
      (`resolveIfcGuid` / `normalizeGuid` de
      [`lib/propiedades/ifcGuid.ts`](lib/propiedades/ifcGuid.ts)). Los objetos
      sin id externo se dejan fuera uno a uno: `convertToObjectIds` falla
      para todo el lote si uno no lo tiene, así que el lote se divide hasta
      aislarlos.
    - Se leen **todos los valores del proyecto** (solo existen los de
      elementos con algo asignado) en páginas de 5.000, por la ruta de solo
      lectura [`/api/graficos/propiedades`](app/api/graficos/propiedades/route.ts).
      La ruta comprueba con el token del usuario que es miembro del proyecto
      (`assertProjectAccess`) y lee directamente las tablas
      `propiedades_definiciones` y `propiedades_valores` de Supabase
      ([`lib/graficos/propiedadesServer.ts`](lib/graficos/propiedadesServer.ts)),
      con la misma clave de servidor que la API de Propiedades. No escribe
      nada.
    - Los atributos inactivos solo se ofrecen si algún elemento conserva
      valores. Si Propiedades no tiene base de datos en ese despliegue, el
      recuadro lo indica y el resto de la extensión funciona igual.

**Fechas**: se reconocen las propiedades de tipo fecha del modelo
(`DateTime`, marcas de tiempo UNIX) y los textos que son **solo** una fecha
(`2026-03-15`, `2026-03-15T10:00`, `15/03/2026`, `15.03.2026`; un texto como
`12/05/2024 - Rev B` sigue siendo texto). Se agrupan por mes (`mar 2026`),
en orden cronológico; si hay más meses de los que caben, los más antiguos se
agrupan en "Anteriores". Si en un modelo un dato mezcla fechas y texto, se
trata como texto. El comparativo mes a mes necesita que el modelo tenga
alguna fecha (p. ej. fecha de montaje o de planificación); si no la tiene,
se pueden comparar dos valores de un dato de texto.

**Cómo lee los datos** ([`lib/graficos/viewerReader.ts`](lib/graficos/viewerReader.ts)):
usa el Workspace API del visor: `viewer.getModels("loaded")`,
`viewer.getObjects()` para listar los objetos y
`viewer.getObjectProperties()` en lotes de 250. No necesita access token ni
backend. El visor a veces identifica los objetos por el id del modelo y a
veces por el `versionId` de su archivo, así que se prueban ambos, en el mismo
orden que usa una extensión pública del visor ya validada en proyectos reales.

**Unidades**: el visor entrega las longitudes en mm (aquí se convierten a
**m**), áreas en m², volúmenes en m³ y masas en kg. Los datos booleanos se
muestran como Sí/No.

**Lógica de datos** ([`lib/graficos/modelData.ts`](lib/graficos/modelData.ts),
cubierta por `modelData.test.ts`): aplanado de propiedades, fechas, datos en
común entre modelos, segmentadores, agregación por categoría y comparativo.
La asignación de colores (`colors.ts`), las vistas guardadas
(`savedViews.ts`, que valida lo que lee del almacenamiento) y el informe PDF
(`pdfReport.ts`) tienen sus pruebas en `features.test.ts`.
Cada barra guarda los objetos que la forman (por modelo) para poder
seleccionarlos en el visor. Un dato cuyo tipo difiere entre modelos se
ofrece como texto.

**Colores**: las barras usan un solo color (son una sola serie) salvo con
**Colorear**. El circular usa los 8 colores de una paleta validada para
daltonismo (repetidos, sin tocarse, cuando hay más categorías), más gris
para "Otros". El comparativo usa los dos primeros colores de esa
paleta, validados juntos. Como algunos colores tienen poco contraste sobre
blanco, los gráficos de varias series llevan leyenda con nombres y cada
gráfico tiene su vista de tabla.

---

## Propiedades (proyecto + visor 3D)

Atributos propios del proyecto (por ejemplo "Estado", "Avance (%)", "Fecha
de instalación", "Inspeccionado") que el equipo asigna a los elementos de los
modelos. Los valores se guardan **en la base de datos de esta app (Supabase)**,
identificados por el **IFCGUID** de cada elemento. No se usan los conjuntos de
propiedades (Property Sets) ni los UDA nativos de Trimble Connect, y los
archivos IFC no se modifican.

### Dos superficies, un manifiesto

| Dónde | Qué hace | Quién edita |
|---|---|---|
| **Menú lateral del proyecto → Propiedades** | Catálogo de atributos: crear, editar, desactivar, reactivar y eliminar definiciones (título, tipo, grupo, orden) | Administradores del proyecto. Los demás lo ven en solo lectura |
| **Visor 3D → panel de extensiones → Propiedades** | Formulario con los atributos activos para los elementos seleccionados en el modelo; "Guardar" asigna los valores a todos. Más pestañas: **Seleccionar por agrupación** (selecciona elementos por sus valores) y **Simulador** (los muestra en el tiempo según una fecha) | Los administradores y los **responsables** de cada atributo. Los demás miembros solo consultan |

Las dos superficies son la misma página (`/propiedades`) registrada con **un
solo manifiesto**, [`public/manifest-propiedades.json`](public/manifest-propiedades.json),
con `"extensionType": ["project", "3dviewer"]`. Las definiciones de tipos del
paquete `trimble-connect-workspace-api` documentan esta combinación: *"Extension
with ["project", "3dviewer"] can use the extension.getHost to identify the
extension host type"*. Al cargar, la página llama a `extension.getHost()`:
en el proyecto registra la entrada del menú (`ui.setMenu`) y muestra el
catálogo, y en el visor muestra el formulario.

Por si el visor no ofreciera la extensión instalada con ese manifiesto
combinado, hay un respaldo solo para el visor:
[`public/manifest-propiedades-visor.json`](public/manifest-propiedades-visor.json)
(`/propiedades/visor`, `"extensionType": ["3dviewer"]`, `"type": "panel"`),
que siempre abre el formulario. Usa la misma base de datos y el mismo catálogo.

El botón ⚙ del panel abre el catálogo **dentro del mismo panel** (con
"← Volver a Propiedades"). No puede saltar a la página del menú lateral,
porque `extension.goTo` solo acepta las rutas `settings-extensions`,
`settings-details` y `3dviewer`.

### Cómo se obtiene el IFCGUID

La selección del visor (`viewer.getSelection()` y el evento
`viewer.onSelectionChanged`) entrega **ids de tiempo de ejecución**
(`objectRuntimeIds`). Esos ids cambian entre sesiones, así que no sirven para
guardar valores. Para cada elemento seleccionado, el panel
([`lib/propiedades/selection.ts`](lib/propiedades/selection.ts) +
[`lib/propiedades/ifcGuid.ts`](lib/propiedades/ifcGuid.ts)) hace lo siguiente:

1. **Lee sus propiedades** con `viewer.getObjectProperties`. Si alguna se
   llama `IfcGUID`, `IfcGlobalId`, `GlobalId` o `GUID`, su valor es el
   IFCGUID. Las comparaciones ignoran mayúsculas, espacios, `_`, `.` y `-`, y
   las propiedades se prueban en ese orden de prioridad. Revit exporta
   `IfcGUID`. `Tipo IfcGUID` / `Type IfcGUID` (el GUID del *tipo*, no del
   elemento) no coincide a propósito.
2. **Pide su id externo** con `viewer.convertToObjectIds`. Las definiciones
   del Workspace API documentan que, para modelos IFC, el id externo es el
   **GUID sin comprimir** (formato de 36 caracteres, p. ej.
   `0b3a6d2e-1f4c-…`). Se convierte al IFCGUID de 22 caracteres con el
   algoritmo estándar de IFC (el mismo de IfcOpenShell).
3. **Normaliza y valida.** Todo se guarda en la forma de 22 caracteres
   (`^[0-3][0-9A-Za-z_$]{21}$`). Si hay propiedad y también id externo y no
   coinciden, gana la propiedad, y el panel avisa de la diferencia.

Limitaciones:

- **Geometría no IFC.** Algunos objetos no tienen IFCGUID: DWG, mallas,
  nubes de puntos, o modelos sin GlobalId ni id externo. Para ellos el panel
  muestra un aviso con sus nombres y no les asigna valores. El resto de la
  selección se sigue editando normalmente.
  `convertToObjectIds` falla si *cualquier* objeto del lote no tiene id
  externo; en ese caso se pregunta objeto por objeto.
- **El IFCGUID depende de quien exporta el IFC.** Revit conserva el IfcGUID
  entre exportaciones (está guardado en el elemento). Otras herramientas
  pueden regenerarlo, y en ese caso los valores quedan asociados al GUID
  anterior.
- **Pendiente de confirmar con un modelo real.** Esta resolución se basa en la
  documentación del SDK, no en una prueba con un modelo real. En el panel,
  **"Origen del IFCGUID"** muestra para cada elemento:
  - el IFCGUID resuelto;
  - de dónde salió;
  - el id externo crudo;
  - cualquier diferencia entre las fuentes.

  Compáralo con el `GlobalId` que muestra el panel de propiedades del visor
  la primera vez que se use en un modelo.

### Comportamiento del formulario (visor)

- **Agrupación y controles.** Los atributos se agrupan por categoría, en
  secciones plegables ordenadas por el campo "orden". Cada tipo tiene su
  control:
  - **Texto:** campo de texto.
  - **Número:** campo numérico; acepta coma o punto decimal.
  - **Sí / No:** botones Sí, No y Sin valor.
  - **Fecha:** se escribe `DD-MM-AAAA` y tiene calendario propio. El selector
    nativo depende del idioma del navegador y no se puede abrir dentro del
    iframe de Trimble Connect.
- **Valores mixtos.** Cuando los elementos seleccionados tienen valores
  distintos (incluido "unos tienen valor y otros no"), el campo muestra
  **"Valores mixtos"**.
  - Si no lo tocas, **no se guarda**: cada elemento conserva su valor.
  - Si lo editas, antes de guardar aparece una confirmación explícita que
    dice qué se va a reemplazar en cuántos elementos.
  - Lo mismo ocurre al borrar un valor existente.
- **Solo se envían los campos editados.** Un cambio que deja el campo igual
  no cuenta.
- **Cambio de selección con cambios pendientes.** La nueva selección queda en
  espera con un aviso y dos opciones: "Guardar en la selección anterior" o
  "Descartar cambios". Nunca se pierden ni se aplican cambios en silencio.
- **Elementos repetidos.** Si dos objetos seleccionados tienen el mismo
  IFCGUID (p. ej. el mismo elemento en dos modelos), se guarda una sola vez.
- **Metadatos.** Cada valor guarda quién lo modificó y cuándo; el panel lo
  muestra como "Modificado por … el DD-MM-AAAA".

### Responsables: quién asigna cada atributo

Cada atributo puede tener **responsables**: personas o grupos del equipo del
proyecto en Trimble Connect (el mismo listado de usuarios y grupos de la
sección de equipo/contactos del proyecto). Por ejemplo, a David Pérez o al
grupo "Calidad" para los atributos de calidad.

- **Quién puede asignar valores en el visor:** los administradores del
  proyecto y los responsables del atributo. Un responsable puede estar
  nombrado directamente o pertenecer a un grupo responsable.
- **Sin responsables**, el atributo lo asignan solo los administradores.
- **Los demás miembros** ven los valores pero no los cambian. En el panel,
  cada campo que no pueden editar aparece como solo lectura, con un candado y
  el texto "lo asignan …". Si no pueden editar ninguno, el panel lo avisa
  arriba.
- **Validación en el servidor.** La regla se aplica también al guardar: si un
  cambio incluye un atributo que el usuario no puede asignar, se rechaza todo
  (403 `not-responsable`) y no se guarda nada.
- **Pertenencia a grupos.** Se consulta en Trimble Connect con
  `GET /projects/{id}/users?groupId=…`, solo para los grupos que aparecen como
  responsables, y se guarda en caché 2 minutos. Por eso un cambio en los
  grupos de Trimble puede tardar hasta 2 minutos en notarse.

**Dónde se asignan (solo administradores), en el catálogo:**

- **Al crear o editar un atributo**, en el campo "Responsables". Es un
  buscador de personas y grupos del proyecto que ignora tildes; se agregan
  con clic o Enter y se quitan con la ×.
- **Con "Responsables del grupo"**, en la cabecera de cada grupo. Lo que se
  agrega o quita ahí se aplica a todos los atributos del grupo. Los
  responsables asignados a un solo atributo no cambian.
- **Al crear un atributo en un grupo existente**, se proponen los
  responsables que comparten todos los atributos de ese grupo.

Para mostrar los responsables se usa el nombre actual que tiene la persona o
el grupo en Trimble Connect. Además se guarda el nombre que tenía al
asignarse, que se muestra si la lista de contactos no está disponible.

### Seleccionar por agrupación (pestaña del panel del visor)

Es la segunda pestaña del panel Propiedades del visor 3D: **Propiedades** |
**Seleccionar por agrupación**. Está en la misma extensión y la misma
dirección (`/propiedades`), así que no se instala nada aparte.

- **Las dos pestañas siguen abiertas al cambiar de una a otra:** lo que la
  de agrupación ya leyó no se pierde.
- **De la agrupación a Propiedades:** al seleccionar un grupo, cambia la
  selección del visor y la pestaña Propiedades carga esos elementos. El
  aviso ofrece **"Ver y asignar sus atributos"** para pasar a ella.
- **De Propiedades a la agrupación:** al guardar valores, o al cambiar el
  catálogo, la agrupación vuelve a leer los atributos.
- **Si Trimble recarga el panel**, se recuerda en la pestaña del navegador
  (`sessionStorage`) por qué propiedades se agrupaba y con qué modelos, y se
  vuelve a aplicar.

**Para qué sirve:** para seleccionar en el modelo todos los elementos que
comparten un valor, por ejemplo:

- todos los muros del "Piso 1": agrupar por *Clase* y *Level*;
- todo lo que "cumple calidad?" = Sí: agrupar por ese atributo del proyecto.

**Cómo se usa:**

1. **Modelos.** Se ofrecen todos los modelos cargados en el visor, marcados
   por defecto. La pestaña lee sus propiedades una vez, con barra de
   progreso, y las mantiene mientras el panel siga abierto.
2. **Agrupar por.** Se eligen hasta 3 propiedades con un buscador que
   ignora tildes. Pueden ser:
   - **atributos del proyecto**, los de esta app;
   - **generales**: Clase, Nombre, Tipo y Modelo;
   - **cualquier propiedad nativa de los modelos**, por conjunto (p. ej.
     *Constraints · Level*, *Identity Data · Name*).

   Se ofrecen todas las propiedades, no solo las comunes a todos los modelos.
   Un elemento sin la propiedad cae en el grupo "(Sin valor)".
3. **Resultados.** Cada combinación de valores es un grupo con su número de
   elementos, en orden natural ("Piso 2" antes de "Piso 10") y con
   "(Sin valor)" al final.
   - Al hacer **clic en un grupo** se seleccionan sus elementos en el modelo
     3D (`viewer.setSelection`).
   - Con las casillas se pueden marcar varios grupos y seleccionarlos juntos
     con **"Seleccionar marcados"**.
   - Esa selección carga los elementos en la pestaña Propiedades, así que se
     les pueden asignar atributos de una sola vez.
   - Las fechas se muestran en `DD-MM-AAAA`.
4. **Configuraciones guardadas.**
   - **Qué se guarda:** con un nombre, por qué propiedades se agrupa y con
     qué modelos.
   - **Quién las ve y las borra:** se comparten con todo el proyecto.
     Cualquier miembro puede guardar una, y solo quien la guardó o un
     administrador puede eliminarla.
   - **Al aplicarlas:** se marcan de nuevo esos modelos, si están cargados,
     y se avisa si alguna propiedad ya no existe en ellos.

**De dónde salen los datos.** Las propiedades nativas se leen del visor
igual que en "Gráficos de Modelos" (`lib/graficos/viewerReader.ts` y
`modelData.ts`). Los valores de los atributos del proyecto vienen de
`/api/graficos/propiedades` y se cruzan por IFCGUID con la misma regla del
formulario. Para los modelos sin propiedad `IfcGUID` propia (los IFC), los
identificadores del visor solo se leen cuando se agrupa por un atributo del
proyecto. Después de guardar valores en el formulario, o de cambiar el
catálogo, la pestaña vuelve a leer los atributos.

### Simulador (pestaña del panel del visor)

Es la tercera pestaña del panel Propiedades: **Propiedades** | **Seleccionar
por agrupación** | **Simulador**. Reproduce en el visor 3D la aparición de los
elementos en el tiempo, según una fecha.

1. **Modelos.** Son los mismos de la pestaña de agrupación. Las dos pestañas
   comparten la lectura de los modelos
   ([`components/propiedades/useModelData.ts`](components/propiedades/useModelData.ts)),
   así que cada modelo se lee una sola vez.
2. **Fecha a simular.** Se ofrecen todas las propiedades de fecha de los
   modelos marcados: las nativas (de tipo fecha, o un texto que es una fecha)
   y los **atributos de tipo Fecha del proyecto**. Primero van los del
   proyecto, y cada una indica cuántos elementos la tienen.
3. **Segmentadores: qué simular.** Debajo de la fecha se elige qué
   elementos entran en la simulación, por un dato de texto o fecha (p. ej.
   solo muros, solo el "Piso 1" o una fase), con Todos / Ninguno / buscar.
   El filtro se aplica a todo: la línea de tiempo, el % de avance, la curva
   y los gráficos del avance (los segmentadores de cada gráfico filtran
   además sobre esto). Se indica cuántos se simulan, por ejemplo "Se simulan
   6 de 16 elementos con…".

   **Al segmentar, el modelo muestra de inmediato los elementos
   segmentados.** La línea de tiempo salta al final para mostrarlos todos,
   con su color, y lo que queda fuera se **oculta**. Con ▶ (que pasa a decir
   "Repetir") la simulación arranca desde el inicio solo con esos elementos.
   Lo que queda fuera tiene su propia opción: ocultarlo (por defecto),
   mostrarlo en gris o dejarlo como está.
4. **Línea de tiempo.** Va desde la fecha más antigua hasta la más reciente
   de esa propiedad. Muestra:
   - la fecha actual (`DD-MM-AAAA`);
   - la **curva de avance acumulado** (curva S), con la posición actual
     marcada;
   - un control deslizante para moverse por días;
   - los botones ⏮ (inicio), **▶ Reproducir / ⏸ Pausar**, ⏭ (final) y
     **Hoy** (si hoy cae dentro del rango);
   - la duración de la reproducción completa: 15 s, 30 s, 1 min o 2 min.
5. **Avance.** Es el porcentaje de los elementos simulados que tienen esa
   fecha y que ya aparecieron: los que tienen una fecha igual o anterior a la actual,
   divididos por el total de elementos con la fecha. Se muestra con la
   cuenta, por ejemplo "6 de 16 elementos".

**Avance del día.** Una tarjeta debajo de la línea de tiempo muestra qué
porcentaje del total aparece en la fecha que se está viendo, por ejemplo
"+5,3 % · 1 elemento aparece este día", junto con el acumulado.

- **Días sin avance:** dice desde cuándo no hay avance ("último avance el
  …").
- **Durante la reproducción:** si cada paso salta varios días (obras largas),
  muestra el avance de esos días juntos ("Avance del período, del … al …"),
  para no quedar en 0 % entre fechas.
- **Barras de avance por fecha:** una por día, o por cada N días en líneas de
  tiempo largas, con la fecha actual resaltada. Al hacer clic en una barra se
  va a esa fecha.
- **Día | Semana | Mes:** la tarjeta también da el avance de la **semana**
  (lunes a domingo) o del **mes** calendario hasta la fecha actual, por
  ejemplo "Semana del 09-03 al 15-03-2026 · hasta el 11-03". Las barras pasan
  a ser una por semana o por mes.

**El avance del período en los gráficos.** En los gráficos del avance, la
parte de cada barra que aparece en el día, la semana o el mes elegidos se
dibuja **en naranja** encima de lo acumulado antes, y el tooltip la indica.
Cada gráfico, también el circular, dice cuánto avanzó y en qué categorías,
por ejemplo "Avance del 09-03-2026: +3 objetos · IFCCOLUMN +2 · IFCSLAB +1".
Para eso, `Charts.tsx` admite `increments`: apila esa parte sobre cada barra.

**Qué pasa en el visor:**

- **Al empezar**, se ocultan todos los elementos con esa fecha
  (`viewer.setObjectState`, `visible: false`). A medida que avanza la línea
  de tiempo van apareciendo, y retroceder los oculta de nuevo.
- **El naranja del modelo es el período de la tarjeta "Avance del día":**
  los elementos del día, la semana o el mes que ya están visibles. En modo
  Día, mientras se reproduce, marca los días que avanzó cada paso. Al hacer
  clic en un mes (o en una semana o un día) de la tarjeta, el modelo va a esa
  fecha y pinta en naranja lo de ese período. Al cambiar de período solo se
  actualiza la diferencia. Se puede apagar en Opciones, y mientras un gráfico
  colorea el modelo no se usa.
- **Elementos que no entran:** hay dos opciones separadas.
  - **Fuera de los segmentadores:** por defecto se ocultan.
  - **Sin esa fecha entre los segmentados:** por defecto quedan en gris como
    contexto.

  En ambos casos se puede elegir ocultar, gris o dejar como están. Cambiar
  una opción rehace el modelo en la misma fecha.
- **"Restablecer modelo"** devuelve la visibilidad y los colores que la
  simulación cambió. También se restablece al cambiar de fecha, de modelos o
  de opción, y al cerrar el panel.
- **Contenedores del modelo:** proyecto, edificio, niveles y ensambles
  (como un muro cortina) **nunca se ocultan ni se pintan**. En Trimble
  Connect, ocultar un padre oculta todo lo que tiene debajo, y mostrar un hijo
  no lo trae de vuelta mientras el padre siga oculto: por eso, en un modelo
  real, segmentar "solo columnas" dejaba el visor vacío. Antes de preparar la
  simulación se leen, una vez por conjunto de modelos, los ancestros de todos
  los elementos (`viewer.getHierarchyParents`, en los árboles espacial, de
  contención y de ensambles; ver
  [`lib/propiedades/hierarchy.ts`](lib/propiedades/hierarchy.ts)), y se
  excluyen de todo lo que se oculta o se pone en gris. Los elementos con la
  fecha simulada sí se ocultan y se muestran siempre.
- **Pausa automática:** la reproducción se pausa al salir de la pestaña.
- **Cola de cambios:** los cambios al visor van en cola, uno a la vez. Si la
  reproducción va más rápido que el visor, se juntan en un solo cambio.

**Gráficos del avance.** Debajo de la línea de tiempo hay tres gráficos,
iguales a los de Gráficos de Modelos: barras verticales, barras horizontales y
circular. El tipo se puede cambiar en cada uno. Cada gráfico se configura con
**Categorías** (cualquier dato de los modelos o atributo del proyecto) y
**Valor** (cantidad de objetos o la suma de un dato numérico).

- **Qué cuentan:** solo los elementos que **ya aparecieron** en la fecha
  actual. Si ese día se ven 5 columnas, los gráficos muestran esas 5.
- **Se llenan sin saltar:** las categorías, su orden y la escala del eje son
  los del final de la línea de tiempo. Así las barras crecen hacia su tamaño
  final en lugar de reordenarse o cambiar de escala, y en el circular cada
  categoría conserva su color.
- **Selección:** al hacer clic en una barra o sector se seleccionan en el
  modelo esos elementos.
- **Segmentadores por gráfico:** cada gráfico tiene los suyos, como en
  Gráficos de Modelos. Se elige un dato de texto o fecha y se marcan los
  valores que se quieren ver (Todos / Ninguno / buscar). Filtran solo ese
  gráfico y lo que colorea en el modelo.
- **"🎨 Colorear" por gráfico:** las barras toman un color por categoría,
  fijo durante toda la línea de tiempo, con su leyenda. En el modelo, cada
  elemento **aparece con el color de su categoría** a medida que avanza la
  simulación. Solo un gráfico colorea a la vez, y mientras tanto se apaga el
  resaltado naranja. Los elementos que no pasan los segmentadores conservan
  su color. Al apagarlo, los elementos ya mostrados recuperan su color; si la
  simulación no estaba corriendo, activarlo la inicia en la fecha actual.
  "Restablecer modelo" también lo apaga.
- **Configuración:** se recuerda en la pestaña del navegador.
- **Piezas reutilizadas:** usan las mismas piezas de gráfico de Gráficos de
  Modelos ([`components/graficos/Charts.tsx`](components/graficos/Charts.tsx),
  que admite una escala fija con `maxValue`) y su misma agregación.

La lógica (orden por fecha, conteo hasta una fecha, curva de avance y
gráficos del avance) está en
[`lib/propiedades/simulation.ts`](lib/propiedades/simulation.ts), con
pruebas.

### Catálogo (menú del proyecto)

- **Edición solo para administradores.** Lo decide el rol del usuario en el
  proyecto (`role: "ADMIN"` en `GET /projects/{id}/users` de la API REST de
  Trimble Connect). La comprobación se hace en el servidor; la interfaz solo
  oculta los botones.
- **Grupos.** Se elige uno existente (lista desplegable) o se escribe uno
  nuevo.
- **Desactivar.** Un atributo desactivado no aparece en el formulario ni
  admite valores nuevos, pero **sus valores se conservan** y el panel los
  muestra en "Atributos inactivos con valores". Se puede reactivar.
- **Eliminar.** Solo es posible si el atributo **no tiene ningún valor**. Si
  tiene valores, la base de datos lo impide además de la interfaz
  (`on delete restrict`, error 409 en la API).
- **El tipo de dato no se puede cambiar** una vez que el atributo tiene
  valores.
- **Títulos únicos.** No puede haber dos atributos con el mismo título en el
  proyecto, sin distinguir mayúsculas ni tildes.

### Esquema de la base de datos

[`supabase/propiedades.sql`](supabase/propiedades.sql), en la misma Supabase
que usa "Validación":

| Tabla | Columnas principales |
|---|---|
| `propiedades_definiciones` | `id` (uuid), `project_id`, `title`, `data_type` (`text` / `number` / `boolean` / `date`), `group_name`, `sort_order`, `active`, `responsables` (jsonb: lista de `{ type: "user" \| "group", id, name }`), `created_at/by`, `updated_at/by` |
| `propiedades_agrupaciones` | `id` (uuid), `project_id`, `name` (único por proyecto sin distinguir mayúsculas), `config` (jsonb: `{ fields: [{ key, label, group }], modelNames: [...] }`), `created_at`, `created_by`, `created_by_id` |
| `propiedades_valores` | `id`, `project_id`, `model_id` (informativo), `ifc_guid` (22 caracteres, validado), `attribute_id` → definición (`on delete restrict`), una columna tipada por tipo (`value_text`, `value_number`, `value_boolean`, `value_date`; exactamente una con valor), `updated_at`, `updated_by` |

- **Clave del valor.** Cada valor es único por **(proyecto, IFCGUID,
  atributo)**. El `model_id` es solo informativo: el mismo elemento en una
  versión nueva del modelo conserva sus valores.
- **Fechas.** Se guardan como `date` (ISO). Al usuario siempre se le muestran
  como `DD-MM-AAAA`.
- **Vista de conteo.** `propiedades_definiciones_uso` cuenta los valores de
  cada definición.
- **Guardado atómico.** La función `propiedades_guardar_valores` guarda un
  lote de forma atómica (todo o nada). Antes de escribir comprueba que cada
  atributo sea del proyecto y esté activo, y un valor `null` borra.
- **Acceso.** RLS está activado y sin políticas: solo el servidor, con la
  clave de servicio, lee y escribe.

### API

Todas las rutas requieren `?projectId=` y el token del usuario
(`Authorization: Bearer`, el mismo de `extension.requestPermission("accesstoken")`).
El servidor comprueba que el usuario sea miembro del proyecto. Además, para
cambiar el catálogo comprueba que sea administrador, y para guardar valores,
que sea administrador o responsable de cada atributo.

| Método y ruta | Uso |
|---|---|
| `GET /api/propiedades/definiciones` | Catálogo completo (activas e inactivas, con su número de valores y responsables), si el usuario puede editarlo (`canEdit`) y qué atributos puede asignar (`editableIds`) |
| `POST /api/propiedades/definiciones` | Crear: `{ title, dataType, group?, sortOrder?, responsables? }` (solo administradores) |
| `PATCH /api/propiedades/definiciones/{id}` | Editar o desactivar/reactivar: `{ title?, dataType?, group?, sortOrder?, active?, responsables? }` (solo administradores) |
| `DELETE /api/propiedades/definiciones/{id}` | Eliminar; 409 si ya tiene valores (solo administradores) |
| `POST /api/propiedades/valores/consulta` | Valores de uno o varios elementos: `{ ifcGuids: [...] }` |
| `PUT /api/propiedades/valores` | Upsert en varios elementos a la vez: `{ elements: [{ ifcGuid, modelId }], changes: [{ attributeId, value }] }`. `value: null` borra. Fechas en ISO (`AAAA-MM-DD`). 403 `not-responsable` si incluye un atributo que el usuario no puede asignar |
| `GET /api/propiedades/agrupaciones` | Configuraciones de "Seleccionar por agrupación" guardadas en el proyecto; cada una dice si el usuario puede eliminarla (`canDelete`) |
| `POST /api/propiedades/agrupaciones` | Guardar una: `{ name, fields: [{ key, label, group }], modelNames }` (cualquier miembro; hasta 3 propiedades; 409 `duplicate-name` si el nombre ya existe) |
| `DELETE /api/propiedades/agrupaciones/{id}` | Eliminarla (quien la guardó o un administrador; 403 `not-owner` para los demás) |
| `GET /api/propiedades/contactos` | Personas y grupos del proyecto para elegir responsables: `{ users: [{ id, name, email, pending }], groups: [{ id, name, usersCount }] }` (solo administradores) |

Cada solicitud admite hasta 2.000 elementos y es atómica (todo o nada). Para
selecciones más grandes (el panel lee hasta 5.000 objetos), el panel envía
varios lotes. Si uno de ellos fallara, los anteriores ya quedarían guardados;
el panel lo dice y conserva los cambios para volver a guardar.

### Configuración

No hay variables nuevas: usa las mismas `SUPABASE_URL` /
`SUPABASE_SERVICE_ROLE_KEY` de "Validación". Solo hay que ejecutar una vez
[`supabase/propiedades.sql`](supabase/propiedades.sql) en el **SQL Editor** de
Supabase. Hasta entonces, la API responde con un mensaje que indica ese paso.
**Al actualizar**, por ejemplo cuando se agregaron los responsables o las
configuraciones guardadas, vuelve a ejecutar el mismo archivo: es seguro
repetirlo y no borra datos. Si falta hacerlo, lo demás sigue funcionando,
pero guardar responsables o configuraciones muestra un mensaje que pide ese
paso.
En `npm run dev` sin variables de Supabase, los datos se guardan en memoria.

---

## Presupuesto (proyecto + visor 3D)

Presupuesto del proyecto con **catálogos de insumos y de partidas (APU)**
clasificados con **OmniClass**, y con sus partidas asociadas a los elementos
de los modelos 3D por **IFCGUID**, de donde puede salir el metrado. Todo se
guarda en la base de datos de esta app (Supabase); no se usan los Property
Sets ni los UDA de Trimble Connect.

| Dónde | Qué hace |
|---|---|
| **Menú lateral del proyecto → Presupuesto** (`/presupuesto`) | El presupuesto: subpresupuestos con títulos y partidas, análisis de precios unitarios, catálogos, lista de insumos, gastos generales, pie, importación y exportación |
| **Visor 3D → panel de extensiones → Presupuesto** (`/presupuesto/visor`) | Elegir una partida del presupuesto guardado y **agregar o quitar** los elementos seleccionados; medirlos (volumen, área, longitud, peso o conteo) y seleccionarlos en el modelo |

Como Propiedades, es una sola página con `"extensionType": ["project", "3dviewer"]`
([`public/manifest-presupuesto.json`](public/manifest-presupuesto.json)) y un
respaldo solo para el visor ([`public/manifest-presupuesto-visor.json`](public/manifest-presupuesto-visor.json)).
La conexión con Trimble Connect (token, menú, visor) es común a las dos:
[`components/trimble/ExtensionShell.tsx`](components/trimble/ExtensionShell.tsx).

### Catálogos y base maestra

- **Insumos**: código, descripción, unidad, precio, tipo (**MO** mano de obra,
  **MT** materiales, **EQ** equipos y herramientas, **SC** subcontratos), IU
  (índice unificado) y código OmniClass (p. ej. Tabla 23 Productos, 41
  Materiales o 34 Roles). Lo que se cobra como porcentaje usa la unidad
  **%MO** (de la mano de obra de la partida, lo usual para la herramienta
  menor) o **%** (de la suma de las demás líneas de la partida).
- **Partidas**: código, descripción, unidad, rendimiento (unidades por día),
  jornada (horas), código OmniClass de la **Tabla 22 (Resultados de trabajo)**
  y su APU: insumos y subpartidas (otras partidas del catálogo) con cuadrilla o
  cantidad. La app trae las divisiones de la Tabla 22; cualquier otra tabla se
  importa desde Excel (hoja OmniClass).
- **Base maestra.** Los catálogos pertenecen a un proyecto. Cada proyecto usa
  los suyos o, desde ⚙ Configuración, los de un **proyecto base** (por ejemplo
  "BASE DE DATOS PRESUPUESTOS"): una sola base para toda la empresa, que
  mantienen los administradores y editores de ese proyecto. Las obras la usan
  en solo lectura. Para conectar una base hay que ser administrador de la obra
  y administrador o editor de la base, para que nadie comparta sus precios sin
  permiso.
- No se elimina un insumo que usa alguna partida del catálogo, ni una partida
  que es subpartida de otra (409 `in-use`). Los códigos no se repiten dentro
  de un catálogo.

### El presupuesto

**Rediseño con el aspecto de Trimble (desde el 14-12-2026, en 8 fases).** La
maqueta y las decisiones están en `docs/mock-presupuesto/` (fuera de git).
Fase 1 (publicada): la pantalla tiene ahora tres franjas y una tarjeta.
- **Pestañas de módulo.** Presupuesto · Programación (Gantt) · Calendarios y
  Recursos ▾ (calendario laboral, valorizado y de insumos) · Control y Valor
  Ganado ▾ (línea base, avance, valor ganado, curva S). Las dos últimas abren
  la programación con esa ventana ya abierta.
- **⚙ Catálogos y Ajustes ▾.** Reúne catálogo de insumos, catálogo de
  partidas, rendimientos de referencia, lista de insumos, gastos generales y
  pie.
- **Barra de estado.** Muestra «Guardado el DD-MM-AAAA por …» o «Cambios sin
  guardar», y el total del subpresupuesto (la última fila del pie con valor).
- **Acciones.** + Nueva Partida, Asistente IA, Guardar (azul solo cuando hay
  cambios), Importar Excel, Exportar ▾ (PDF del subpresupuesto o Excel de
  todo) y ⚙ Configuración.
- **Tabla «Presupuesto Base / WBS».** Usa los estilos de
  `components/presupuesto/modus.module.css`.
  - Los capítulos van en gris y la fila elegida en azul claro con una raya a
    la izquierda.
  - Las columnas son Ítem, Partida, Unidad, Metrado, CU, Parcial, Mano de Obra,
    Materiales y **Vínculo 3D**. «Más columnas» agrega Equipos, Subcontratos y
    Subpartidas, y se recuerda en el navegador.
  - El chip **3D** reemplaza los botones «3D/Manual» y «▼ n». En azul muestra
    el metrado que sale del modelo y cuántos elementos lo suman («3D 147.55 M3
    (92 elem.)»); en blanco, cuántos elementos tiene una partida de metrado
    manual («3D · 4 elem.»). Al pulsarlo se abre la memoria de cantidades.
  - La lógica está en `lib/presupuesto/tablaVista.ts`.
- **Estados.**
  - Al cargar se ven filas grises con la misma forma.
  - Un subpresupuesto vacío ofrece «Crear primer capítulo», «Agregar partidas
    del catálogo» e «Importar Excel». Este último es la importación al
    catálogo que ya existía.
  - En solo consulta se ocultan Nueva Partida, Guardar, Importar y las
    herramientas de edición.
- **Lo que no cambió.** La edición con el teclado sigue igual.

Fase 2 (publicada): el **panel derecho** «Auditoría 3D y Asistente IA».
- **Dónde está.** Va al lado de la tabla y mide entre 390 y 560 px según la
  pantalla. Se cierra con × para que la tabla use todo el ancho, y se reabre
  con «Mostrar panel». Lo hace `components/presupuesto/Inspector.tsx`.
- **APU e Insumos.** Es el análisis de precios que antes estaba debajo de la
  tabla, en forma angosta (`ApuEditor` con `compacto`).
  - Arriba van rendimiento, jornada, metrado y costo unitario, y la fuente del
    rendimiento si viene de la tabla de referencia.
  - Los insumos se agrupan por tipo (mano de obra, materiales, equipos…) con su
    subtotal. Cada nombre ocupa hasta dos líneas, con la unidad debajo.
  - Se editan como antes: cuadrilla, cantidad y precio. Abajo están «+ Agregar
    insumo», «+ Subpartida» y «Nueva subpartida».
  - Al pulsar el **CU** de una partida en la tabla (muestra ✎) se abre esta
    pestaña.
- **Modelo BIM (n).** Dice de dónde sale el metrado (del modelo, con cuántos
  elementos y qué campo, o a mano) y tiene «Ver en el visor 3D». En la fase 3
  esta pestaña tendrá el visor dentro del panel.
- **Especificación IA.** Muestra la descripción del trabajo, los criterios de
  aceptación y el responsable (el diccionario de la EDT). Tiene «Editar
  especificación» y el Asistente IA. En la fase 4 aquí llegan las propuestas
  de la IA, que alguien acepta o descarta.
- **Historial.** Por ahora dice cuándo y quién guardó el presupuesto. El
  registro por partida llega en la fase 5.
- **«+ Nueva Partida».** Abre el formulario en el panel, no en una ventana
  encima: `ApuDialog` con `enPanel`. La partida entra debajo de la fila que
  esté elegida en la tabla, así que se puede elegir el sitio con el formulario
  abierto. Al aceptarla, el panel pasa a su análisis. Editar una partida
  existente (✎) sigue abriendo la ventana completa.
- **Descripciones largas.** En la tabla ahora ocupan hasta dos líneas.

Fase 3 (publicada): el **visor 3D dentro del panel**, pestaña «Modelo BIM (n)».
- **Cuándo se abre.** El visor de Trimble (el mismo incrustado de la
  programación, `MiniVisor.tsx`) se abre la primera vez que se muestra la
  pestaña. Después sigue cargado mientras el panel esté abierto, aunque se
  cambie de pestaña o de partida; al cerrar el panel se libera.
- **Qué muestra.** Al elegir una partida carga sus modelos, pinta sus
  elementos en azul Trimble y acerca la vista a ellos. Dice cuántos encontró
  («12 de 12 elementos en azul») y cuántos no están en la versión cargada.
- **El chip «3D»** de la tabla abre esta pestaña y, desde el 24-12-2026, la
  pantalla de la memoria de cantidades de la partida (también con el botón
  «Memoria de cantidades» de la pestaña).
- **Herramientas.**
  - **Orbitar:** girar el modelo con el mouse.
  - **Encuadrar:** volver a acercar la vista a la partida.
  - **Aislar:** ocultar todo lo que no es de la partida; se pulsa otra vez
    para mostrar todo.
  - **Vincular:** vincula a la partida lo seleccionado en el visor. Cada
    elemento se mide igual que la partida (su campo o fórmula) y se guarda con
    su memoria. Los que ya estaban vinculados no se vuelven a medir, para no
    cambiar su cantidad sin avisar (`planVincular` en
    `lib/presupuesto/miniVisor.ts`).
  - **Desvincular:** quita de la partida lo seleccionado, después de
    preguntar. Nunca quita elementos marcados como ejecutados (se conserva el
    avance) ni toca los de otras partidas (`planDesvincular`).
  - Después de vincular o desvincular, el metrado de la tabla se recalcula.
  - **Partida sin forma de medir (corrección del 16-12-2026).** Si la partida
    todavía no dice con qué se mide, «Vincular» pregunta antes de guardar:
    sugiere la propiedad según la unidad (M3 → volumen, M2 → área, ML →
    longitud, UND → conteo) y deja elegir «Solo vincular (metrado escrito a
    mano)». Antes los elementos entraban sin cantidad y el metrado se quedaba
    en 0.
  - **⚖ Medir con…:** mide de nuevo los elementos ya vinculados que están en
    los modelos cargados, con la propiedad elegida, y la guarda como la forma
    de medir de la partida. Los que están en otros modelos conservan su
    cantidad y los ejecutados conservan su fecha (`planMedir`). El botón se
    resalta, con un aviso debajo, cuando hay elementos vinculados sin cantidad.
  - Si la partida tiene el metrado escrito a mano, la pestaña muestra cuánto
    suman sus elementos y el botón **«Usar el metrado del modelo»** (queda
    pendiente de guardar).
  - **Alerta de versión nueva (17-12-2026).** Al elegir una partida, el visor
    compara sus elementos con la versión del modelo que cargó: si es más
    reciente que la última revisada (tabla de la fase 8 de la secuencia BIM),
    si hay elementos vinculados que ya no están (por ejemplo, muros que se
    volvieron columnas y tienen otro IFCGUID) o si la cantidad medida con la
    forma de medir de la partida cambia, sale arriba del visor un aviso
    naranja con la cantidad guardada y la de esta versión
    (`revisarPartida`). Ofrece «Quitar los que ya no están» (pregunta antes;
    los ejecutados se conservan con su cantidad) y «⚖ Actualizar cantidades»,
    y recuerda vincular los elementos nuevos. Nada se guarda solo. Si la
    versión es nueva pero la partida no cambia, sale una nota verde. Con más
    de 3.000 elementos no se vuelve a medir en cada clic (solo se avisan los
    faltantes).
    También compara los datos del modelo guardados en la memoria (Tipo,
    Level…) con los de la versión cargada (`cambiosDeDatos`): un elemento
    puede conservar su IFCGUID y cambiar, por ejemplo un muro exportado ahora
    como columna («Tipo: IFCWALL → IFCCOLUMN»). «⚖ Actualizar cantidades y
    datos» vuelve a medir y guarda también la memoria con los datos nuevos.
  - **Memoria de cantidades ↔ visor del panel (17-12-2026, fase 1 de 3).**
    Con la memoria abierta, pulsar una fila (o Enter sobre ella) selecciona
    ese elemento en el visor del panel y acerca la vista; si el panel muestra
    otra partida, pasa a «Modelo BIM» de esta y selecciona el elemento cuando
    termina de cargar. Elegir en el visor un elemento de la partida marca su
    fila en azul claro y la trae a la vista. `lib/presupuesto/canalVisor.ts`
    reconoce el eco del visor de lo que pidió la tabla, así no hay bucles.
    «Ver 3D» sigue abriendo el visor completo de Trimble.
  - **Estado de cada elemento en la memoria (17-12-2026, fase 2 de 3).** Junto
    al IFCGUID, la columna «Estado» (hoy «Estado 3D», en la pantalla de la
    memoria) dice cómo está cada elemento frente a la versión del modelo
    cargada en el visor del panel: «✓ Enlazado 3D», «⚠ No está en el modelo»
    (ya no está) o «⚠ Modificado» (cambió su cantidad o un dato del modelo,
    como Tipo o Nivel). Al pasar el cursor o llegar con el teclado, un aviso
    dice el motivo («Área cambió de 0.90 m² a 1.15 m² respecto a lo
    guardado»). Usa la misma comparación del aviso naranja del panel
    (`estadosDeElementos` en `lib/presupuesto/miniVisor.ts`); «Enlazado 3D»
    sin ✓ es que la partida aún no se revisó en «Modelo BIM». Al quitar elementos (los que ya
    no están, o «Desvincular») se puede escribir un motivo, que queda en el
    Historial; los ejecutados nunca se quitan. Después de vincular, quitar o
    medir, la memoria se recarga sola. La memoria pasó a la hoja de estilos
    Modus (`modus.module.css`).
  - **Botón «☰ Propiedades» (17-12-2026, fase 3 de 3).** En la tarjeta Metrado
    de «Modelo BIM», junto a «Memoria de cantidades». Activo (azul claro),
    muestra todos los grupos de propiedades del elemento elegido en la
    memoria o en el visor del panel (también uno que no sea de la partida),
    leídos de la versión cargada: unidades (m, m², m³), fechas DD-MM-AAAA y
    el buscador «Filtrar parámetro…» (sin importar tildes; si coincide el
    nombre del grupo, queda completo). Estados: cargando (barras grises), sin
    elemento elegido, error de lectura del modelo. Es solo lectura para
    todos, también para quien solo consulta: nunca escribe en los Property
    Sets de Trimble. Lógica en `lib/presupuesto/propiedadesElemento.ts`;
    el visor la entrega por `canalVisor`.
- **Solo consulta.** Se puede mirar, encuadrar y aislar; no aparecen
  Vincular ni Desvincular.
- **Prueba.** El visor real solo abre dentro de Trimble Connect. Para probar
  en el navegador, `visorDePrueba.conectar` de `MiniVisor.tsx` deja poner un
  visor falso en la página temporal.

Fase 4 (publicada): la pestaña **«Especificación IA»** con la propuesta de la IA.
- **Pedirla.** «✦ Proponer especificación» (o «Proponer una versión mejorada»
  si la partida ya tiene texto) usa la misma tarea del diccionario de la EDT
  del asistente (`generarEdtIA`, instrucciones con NSR-10 y NTC). A la IA solo
  le llegan el ítem, la descripción, la unidad, el capítulo y los textos
  actuales, nunca precios ni cantidades. El contexto del proyecto es el que
  se escribió en el asistente. Muestra lo que costó.
- **Tarjeta morada.** Muestra la descripción del trabajo y los criterios de
  aceptación propuestos, con la confianza de la IA. Si la partida ya tenía un
  texto distinto, debajo aparece «Hoy dice:» con lo que se reemplazaría.
- **Decidir.** «✓ Aceptar y aplicar» registra la decisión y pone el texto en
  la partida (hay que guardar el presupuesto). «✕ Descartar» la rechaza y no
  cambia nada. «✎ Editar criterios» deja corregir los dos textos antes de
  aceptar. Nada se guarda sin que alguien acepte, y el responsable nunca lo
  propone la IA.
- **Borradores pendientes.** La pestaña muestra el borrador pendiente más
  reciente de la partida, aunque se haya pedido desde el asistente
  (`pendienteDe` en `lib/presupuesto/ia/especificacionPanel.ts`).
- **El botón «✦ Asistente IA»** de arriba abre esta pestaña si hay una partida
  elegida; si no, abre el asistente completo, que también se alcanza con «Más
  funciones del asistente».
- Solo consulta: se ve la especificación, sin pedir ni aceptar propuestas.

Fase 5 (publicada): la pestaña **«Historial»** con los cambios de cada partida.
- **Qué se registra.** Cada vez que se guarda el presupuesto, el servidor
  compara la versión guardada con la nueva (`cambiosDocumento` en
  `lib/presupuesto/historial.ts`) y anota, por partida:
  - partidas creadas o eliminadas;
  - descripción, unidad, metrado escrito, origen del metrado, rendimiento y
    jornada (antes → después);
  - insumos agregados o quitados, y cambios de cuadrilla o cantidad;
  - cambios de la descripción del trabajo, de los criterios y del responsable;
  - precios cambiados de los insumos del presupuesto (salen en el historial
    de cada partida que los usa).
  El metrado de una partida medida con el modelo no se anota, porque no es el
  que usa. Vincular o desvincular elementos del modelo también queda anotado.
- **Quién, cuándo y por qué.** Cada registro lleva la persona, la fecha
  DD-MM-AAAA y la hora. «Guardar ▾ → Guardar con motivo…» deja escribir un
  motivo que queda en todos los cambios de ese guardado.
- **Nunca se borra.** La tabla `presupuesto_historial` solo admite agregar
  filas: un disparador en la base de datos rechaza cualquier cambio o borrado.
  El primer guardado de un presupuesto no anota nada (no hay con qué comparar)
  y un guardado en conflicto tampoco.
- **Si falta el SQL.** El presupuesto se guarda igual; arriba aparece un aviso
  de que el historial no se registró y hay que volver a ejecutar
  `supabase/presupuesto.sql`.
- Lo ve cualquier miembro del proyecto, también en solo consulta.

Fase 6 (publicada): **aviso rojo de conflicto al guardar**, partida por partida.
- **Cuándo sale.** Si al guardar otra persona ya guardó una versión más nueva
  (409 `version-conflict`), la pantalla lee lo que ella guardó y lo compara
  con la versión de la que usted partió y con lo que usted tiene en pantalla
  (`compararConflicto` en `lib/presupuesto/conflicto.ts`). Sus cambios siguen
  en pantalla.
- **Qué muestra.** Por cada partida que la otra persona cambió, creó o
  eliminó: el dato (descripción, unidad, metrado, rendimiento, jornada,
  análisis con su CU, especificación) con el valor de antes, el de ella y el
  suyo. En rojo lo que choca: un dato que los dos cambiaron distinto, o una
  partida que ella eliminó y usted había cambiado. Aparte, los precios de
  insumos que cambió y otras partes (subpresupuestos, capítulos, orden de
  filas, pie, gastos generales). Un cambio de precio mueve el CU pero no
  cuenta como cambio del análisis.
- **Decidir.** «Recargar la suya» carga la versión de la otra persona (pide
  confirmación; se pierden los cambios sin guardar). «Guardar la mía encima»
  pide confirmación diciendo cuántas partidas y precios de ella se pierden, y
  guarda sobre la versión que se acaba de mostrar; si mientras tanto alguien
  más guardó, vuelve a salir el aviso. No hay combinación automática: nada se
  pisa sin que la persona lo vea.

Fase 7 (publicada): chip **«Revisadas: X de Y»** en la barra de estado.
- **Qué es una partida revisada** (`motivosPartida` en
  `lib/presupuesto/revision.ts`): el análisis tiene insumos; rendimiento y
  jornada mayores que cero si hay cuadrillas; cada insumo existe, tiene precio
  y cantidad (los de porcentaje, como herramienta menor %MO, no piden precio);
  el CU y el metrado no dan cero. Si la partida mide elementos del modelo,
  además tiene elementos vinculados y usa su cantidad (un metrado escrito
  distinto al del modelo la deja pendiente).
- **El chip** cuenta las partidas del subpresupuesto abierto. Al pulsarlo la
  tabla muestra solo las pendientes con sus capítulos, cada una con un «!»
  cuyo texto dice por qué. «ver todas ✕» vuelve a la tabla completa, y
  también vuelve sola cuando ya no queda ninguna pendiente (el chip se pone
  verde).
- **En el panel**, una partida pendiente muestra arriba «Pendiente de
  revisión» con sus motivos, para corregirla ahí mismo.
- Límite: «al día con el modelo» se mira con la cantidad que tiene hoy el
  presupuesto; las versiones nuevas del modelo se revisan aparte (ver
  «versión nueva del modelo» en la programación).

Fase 8 (publicada): **plantillas del pie: AIU y redondeo**. Con ella termina
el rediseño.
- **Dónde.** «Catálogos y Ajustes → Pie del presupuesto → Plantillas: AIU y
  redondeo…».
- **AIU (Colombia).** Administración, imprevistos y utilidad como porcentaje
  del costo directo (la administración también puede salir de la hoja de
  gastos generales: CD × FGG), subtotal, **IVA solo sobre la utilidad** y
  total (`pieAiu` en `lib/presupuesto/piePlantillas.ts`). Valores de partida:
  10 %, 5 %, 5 % e IVA 19 %.
- **Redondeo.** Con centavos, pesos enteros, a la centena o al mil. Usa la
  función nueva de las fórmulas `REDONDEAR(valor; decimales)` (decimales
  negativos redondean a decenas, centenas, miles). «Solo redondear el pie
  actual» la aplica a las filas que ya existen sin cambiar nada más.
- **Nada cambia solo.** La ventana muestra las filas nuevas con sus valores
  y el total de hoy frente al nuevo con la diferencia; el pie se reemplaza
  solo al pulsar «Aplicar» (en este subpresupuesto o en todos), y luego hay
  que guardar. Los presupuestos que ya existen conservan su pie.

**Una sola fila por partida (23-12-2026, sin SQL).** Primera de las 5 fases de
la memoria de cantidades consolidada. Una partida va una sola vez en cada
capítulo, con el metrado de todos sus elementos en esa fila.
- **Cuándo dos filas son la misma partida** (`mismaPartida` y
  `gruposRepetidos` en `lib/presupuesto/unirPartidas.ts`): la misma unidad y
  el mismo origen en el catálogo, o el mismo código, descripción y unidad,
  **dentro del mismo capítulo**. La misma partida en capítulos distintos
  («PISO 1», «PISO 2») sigue separada, porque así lo pide la EDT por piso.
- **No se vuelve a repetir.** El Asistente IA de la programación busca la
  partida en el capítulo de destino antes de crearla: si ya está, no la copia
  otra vez y le suma los elementos (`igualEnCapitulo`). En el paso 2 el chip
  de la partida dice «(ya en el capítulo: no se repite)» y en «Partidas de
  cada familia del modelo» la fila dice «Ya está: ítem 1.1». La importación de
  Excel solo carga catálogos, y ya avisa los códigos repetidos.
- **Las que ya están repetidas: chip violeta «N partidas repetidas · unir»**
  en la barra de estado, solo con permiso de edición. Nada se une solo: abre
  la ventana «Unir partidas repetidas» (`components/presupuesto/UnirPartidas.tsx`),
  con un bloque por partida:
  - cada copia con su ítem, sus elementos, su metrado (del modelo o escrito),
    su C.U. y qué pasa con ella: queda, sale, o se deja separada con su
    casilla;
  - la copia que se usa en otra parte (líneas de requisición en Compras,
    mediciones en Control de Obra o avance en algún corte; se leen con
    `POST /api/presupuesto/partidas/usos`) es la que queda; una segunda copia
    usada no se puede quitar y queda separada;
  - si las copias tienen análisis de precios distintos, la persona elige cuál
    se queda, viendo el C.U. de cada una;
  - no se unen copias que miden sus elementos de forma distinta, ni una con
    metrado escrito y otra con metrado del modelo: la ventana dice qué
    igualar primero en el panel «Modelo BIM»;
  - abajo de cada bloque, cuántos elementos y qué metrado tendrá la fila.
- **«Unir N partidas»**: (1) mueve los elementos de las copias a la fila que
  queda, con su forma de medir si no tenía y sus días ejecutados; (2) en la
  programación, los paquetes que tenían varias copias quedan con una sola,
  y cada % pasa a ser su parte de esa fila según el metrado (o el número de
  elementos), con una línea en el historial del paquete; (3) guarda el
  presupuesto sin las copias, con el motivo en el historial. Si algo falla,
  se vuelve a pulsar: lo que ya se hizo no se repite. Pide guardar antes los
  cambios del presupuesto y de la programación. Las líneas base no cambian:
  conservan su foto.

**Datos para agrupar y desglose del metrado (23-12-2026, sin SQL).** Segunda
de las 5 fases de la memoria de cantidades consolidada.
- **Cuatro datos del modelo en toda memoria** (`COLUMNAS_FIJAS_MEMORIA` en
  `lib/presupuesto/types.ts`; `columnasMemoria` los pone siempre primero, antes
  de las columnas propias del proyecto):
  - **Nivel / Piso**: se busca solo, con la misma lista de nombres que usa el
    Asistente IA (Nivel, Level, Nivel de referencia, Nivel base...; el más
    explícito primero, `rangoNivel` en `modeloBim.ts`);
  - **Unidad estructural** (torre, bloque, etapa): la elige cada proyecto en
    ⚙ Columnas, porque cada modelo la llama distinto; sin elegir no se lee ni
    se ofrece para agrupar (`columnasConDato`);
  - **Clase IFC** del elemento (IfcColumn, IfcSlab...);
  - **Material**: se busca solo (Material estructural antes que Material, o el
    nombre de un set «Material» del IFC).
  Para el nivel y el material se puede elegir otra propiedad («Cambiar») y
  volver a la búsqueda automática; la clase IFC no cambia. Se guardan como
  siempre en Supabase por IFCGUID (`presupuesto_elementos.memoria`), nunca en
  Trimble. Las columnas propias siguen siendo hasta 6, y las que el proyecto ya
  tenía se conservan después de las cuatro. De fábrica ya no hay columnas
  propias (antes eran Bloque, Conjunto, Zona, Nombre de zona y Espacio).
- **⚙ Columnas** muestra arriba «Datos para agrupar» (cada dato con de dónde
  se lee, «Cambiar» / «Elegir propiedad» con la búsqueda entre las propiedades
  leídas de los modelos, y «Automático» o «Quitar») y debajo «Otras columnas
  (hasta 6)». El servidor (`validarColumnasMemoria`) acepta de los cuatro solo
  su propiedad: el título y el origen no cambian.
- **Desglose del metrado** en el panel «Modelo BIM» (`desgloseMemoria` en
  `lib/presupuesto/memoria.ts`): lee los elementos de la partida y los agrupa
  por el dato que se elija en «por» (Nivel / Piso de entrada, o cualquier otra
  columna menos el IFCGUID). Cada grupo trae sus elementos, su cantidad, de
  dónde sale (Modelo 3D) y el total acumulado, en orden natural («PISO 2» antes
  que «PISO 10») y con «Sin dato» al final. Si el metrado se escribe a mano, la
  diferencia con los elementos va en una fila **«Ajuste manual»**, así que el
  total siempre es el metrado de la fila (ejemplo: 6.62 + 17.64 + 3.29 +
  120.00 = 147.55 M3). Debajo dice con qué se mide cada elemento, cuántos no
  tienen cantidad y cuántos no tienen el dato elegido. El botón «Memoria de
  cantidades» abre la pantalla de la memoria (fase 3, abajo).
- **Guardar los datos que faltan.** Cuando el visor del panel encuentra
  elementos vinculados cuya memoria no tiene datos que el modelo sí trae
  (`datosPorGuardar` en `miniVisor.ts`), ofrece «⇣ Guardar los datos del
  modelo»: completa solo lo vacío, sin tocar la cantidad ni lo ya guardado
  (un dato que cambió sigue saliendo en la alerta de la versión), y queda en el
  historial de la partida. Para todo el presupuesto de una vez sigue estando
  «Actualizar la memoria de todas las partidas».

**Pantalla de la memoria de cantidades (24-12-2026, sin SQL).** Tercera de las
5 fases de la memoria de cantidades consolidada. La memoria ya no se despliega
debajo de la fila: ocupa el lugar de la tabla del presupuesto
(`components/presupuesto/MemoriaVista.tsx`, lógica en
`lib/presupuesto/memoriaVista.ts`).
- **Cómo se abre.** Con el chip **3D** de la columna «Vínculo 3D» o con el
  botón «Memoria de cantidades» del panel «Modelo BIM». El panel derecho queda
  en «Modelo BIM» de esa partida, para elegir elementos en los dos sentidos.
  Arriba a la izquierda, **«‹ Volver a Presupuesto»** regresa a la tabla. Si la
  partida se borra o se cambia de subpresupuesto, la memoria se cierra sola.
- **Encabezado.** El nombre y el ítem de la partida, y una etiqueta con el
  metrado, los elementos vinculados y el % que sale del modelo («147.55 M3 ·
  12 elementos vinculados · 18.7 % del modelo BIM»): verde si todo sale del
  modelo y cuadra, ámbar si no. Botones «Abrir en el visor de Trimble» (los
  elementos marcados, o todos) y **«⚙ Configurar columnas»** (para quien
  edita), que abre las columnas de la memoria en una ventana.
- **Cuatro tarjetas de resumen:** el metrado total consolidado (con los
  elementos, el % del modelo, el valor y el PU), por nivel / piso, por unidad
  estructural (o «Sin elegir», con el camino para elegirla) y la fuente del
  metrado (Modelo 3D y Manual, con su %, y con qué se mide).
- **Barra de agrupación.** Los criterios van como fichas: de fábrica Nivel /
  Piso › Unidad estructural (si el proyecto eligió su propiedad) › Clase IFC ›
  Material. Se arrastran para cambiar el orden (o con ← → desde el teclado),
  se quitan con ✕ (o Supr) y «+ Agrupar por…» agrega cualquier otra columna
  menos el IFCGUID. «Restablecer» vuelve al orden de fábrica. El orden se
  conserva al pasar de una partida a otra; un orden igual al de fábrica sigue
  las columnas del proyecto (si luego se elige la unidad estructural, entra
  sola).
- **La tabla** (`arbolMemoria`): un nivel por criterio, en orden natural
  («PISO 2» antes que «PISO 10») y «Sin dato» al final, cada grupo con sus
  elementos y su subtotal. Un nivel en el que ningún elemento de esa rama tiene
  el dato no se muestra (así no salen cuatro «Sin dato» uno dentro de otro), y
  un grupo con un solo subgrupo va en una sola fila («PISO 1 › IfcColumn ›
  Concreto 3000 PSI»). Dentro del último nivel, los elementos del mismo tipo y
  la misma cantidad van en una fila («COL-101 a COL-106 Columna rectangular:40
  x 40 (6 und)», parcial «0.512 × 6»), que se abre para verlos uno por uno; «a»
  solo se usa si los códigos van seguidos (si no: «COL-201, COL-202 y 3 más»).
  Con cualquier agrupación el total es el de la partida; si es metrado escrito,
  la fila **«✎ Ajuste manual»** lleva la diferencia, y si la suma del modelo
  no cuadra con el metrado, un aviso dice por qué.
- **Columnas de la tabla:** Código / Elemento, Clase IFC, los datos que no
  son criterio de agrupación y las columnas propias del proyecto, Cant., la
  fórmula (con «ƒ Ver fórmulas de cálculo»: con qué se mide cada elemento y
  cómo se suma cada subtotal, «2.56 + 0.48»), Parcial, Subtotal, **Estado 3D**
  y 👁 (selecciona en el visor del panel). Las filas cortadas muestran el texto
  completo al pasar el mouse.
- **Filtros y búsqueda:** «Solo enlazados 3D» (sin el ajuste manual), «Por
  revisar» (elementos sin cantidad, o que no están o cambiaron en la versión
  cargada), y el buscador por IFCGUID, código, material o cualquier dato. Con
  un filtro, el pie dice «Mostrando X en n de N elementos · Total de la partida
  Y». «Plegar todo» / «Desplegar todo»; con más de 300 elementos los grupos
  abren plegados.
- **Código y elemento** son dos datos fijos nuevos del modelo, en «Datos del
  elemento» de ⚙ Columnas: el **código** es la Marca (Mark) del elemento o, si
  no tiene, su Marca de tipo; el **elemento** es su tipo en el modelo (familia
  y tipo) o, si no tiene, su nombre. Se puede elegir otra propiedad para cada
  uno. Nombran cada elemento y no sirven para agrupar. Como los demás datos del
  modelo, se guardan con «⇣ Guardar los datos del modelo» o «Actualizar la
  memoria de todas las partidas»; mientras falten, la memoria lo avisa y las
  filas muestran el IFCGUID.
- **Alto y ancho.** En una ventana baja la memoria entera se desplaza y la
  tabla conserva al menos unas 8 filas, con el total fijo abajo; a lo ancho,
  la tabla se desplaza cuando no caben todas las columnas.
- Ya no se ordena por columna al pulsar su título: el orden lo da la
  agrupación.

**Inspección de cantidades BIM (24-12-2026, sin SQL).** Cuarta de las 5 fases.
Con la memoria de una partida abierta, la pestaña «Modelo BIM» del panel
derecho se llama **«Inspección de cantidades BIM»**: debajo del visor muestra
la ficha del elemento elegido (`components/presupuesto/InspeccionCantidad.tsx`,
lógica en `lib/presupuesto/inspeccionCantidad.ts`). Con otra partida, o sin la
memoria abierta, el panel sigue como antes.
- **Cómo se elige el elemento.** Con una fila de la memoria (que lo selecciona
  en el visor) o con un clic en el visor (que marca su fila). Si se eligen
  varios, el panel dice cuántos son, cuánto suman y qué % del ítem aportan, y
  pide elegir uno solo para ver su ficha.
- **La ficha.** El código y el elemento, su nivel y unidad estructural, y los
  datos: Clase IFC, IFCGUID, Unidad estructural, Nivel / Piso y Material. Si
  la memoria no los tiene guardados, salen del modelo abierto con la marca
  «del modelo»; si el modelo dice otra cosa que lo guardado, se muestra lo
  guardado con «en el modelo: …» (nada se cambia solo).
- **Fórmula y cubicación del modelo** (solo con el visor abierto, leído de la
  versión cargada y sin guardarse): con qué se mide la partida, las
  dimensiones («3.20 m (Largo) × 0.40 m (Ancho) × 0.40 m (Alto)»), el área
  base (sección para columnas y vigas, planta para losas), el volumen neto
  (`NetVolume`) y el bruto (`GrossVolume`), cada uno con el nombre de la
  propiedad de donde sale. Con las dimensiones se calcula el volumen
  («0.16 m² × 3.20 m = 0.512 m³») y se compara con el del modelo: **✓ Coincide
  con la geometría del modelo** (1 % de tolerancia) o, si no, **«≠ Las
  dimensiones dan …»** con los dos volúmenes. Si el neto es menor que el
  bruto, dice cuánto descuenta (huecos, cortes, uniones).
  Lee los nombres de los cuantificadores IFC (Qto) y los de Revit en español e
  inglés; solo cuentan los números con unidad (m, m², m³).
- **Cantidad guardada y modelo.** La cantidad guardada para la partida y, con
  el visor, la que da hoy el modelo con la misma medición (propiedad o
  fórmula): ✓ si coinciden, o «⚠ El modelo cambió: hoy da …». No la cambia:
  para eso sigue «⚖ Actualizar cantidades y datos».
- **Aporte al ítem:** «0.48 M3 / 8.22 M3 (5.8 % del ítem)» con su barra. Un
  elemento sin cantidad no suma y la ficha lo dice.
- **Elemento de otra partida.** Si se elige en el visor un elemento que no es
  de la partida, sale su ficha con el aviso «no es de esta partida y no suma a
  su metrado».
- **Fuera de Trimble Connect** (o sin el visor abierto) la ficha muestra solo
  lo guardado, y lo dice.
- **«◎ Resaltar en modelo»**, nuevo botón del visor del panel (junto a Aislar):
  deja el resto del modelo en gris transparente, la partida en azul y el
  elemento elegido en naranja, y acerca la vista a él. Sigue la selección
  mientras está prendido; se pulsa otra vez para volver a los colores.
- Abajo, «Abrir en el visor de Trimble» (lo elegido, o toda la partida) y
  «☰ Propiedades» (todas las propiedades del elemento elegido).

**Metrado manual y exportar (24-12-2026, sin SQL).** Quinta de las 5 fases.
En la memoria de una partida, **«+ Agregar metrado manual»** abre una ventana
(`components/presupuesto/LineaMetradoDialogo.tsx`) para lo que el modelo no
tiene o no mide bien: descripción, ubicación y **N.º de veces × largo × ancho ×
alto** (las medidas vacías no multiplican) o una **cantidad directa**. Para
descontar (un vano, un ducto) se escriben las veces en negativo. Mientras se
escribe muestra el parcial («2 × 4.00 × 3.00 × 0.15 = 3.60 M3») y cómo queda el
metrado de la partida (8.22 → 11.82 M3).
- **Se suman a la cantidad del modelo.** El metrado de la partida es la suma
  de sus elementos más sus líneas manuales (`lib/presupuesto/metradoManual.ts`,
  `metradoConsolidado`); el chip de «Vínculo 3D» dice «3D 11.82 M3 (16 elem. +
  1 manual)», y si la partida solo tiene líneas, «✎ 3.24 M3 (2 manuales)». El
  panel «Modelo BIM» explica la suma y su desglose trae la fila «Metrado
  manual». Compras y Control de Obra leen ese mismo metrado consolidado.
- **En la memoria** van en el grupo «✎ Metrado manual», después de los
  elementos, con su subtotal, la marca «Manual» y los botones ✎ (editar) y ✕
  (quitar, con confirmación que dice cómo cambia el metrado). Se pliegan, el
  buscador las encuentra por descripción o ubicación, y «Solo enlazados 3D» y
  «Por revisar» las ocultan. Las tarjetas cuentan las líneas en «Metrado
  total» y en la parte «Manual» de «Fuente del metrado».
- **El metrado escrito no cambia.** Si la partida está en metrado escrito, sus
  líneas se ven pero **no suman** (la memoria lo avisa) y el botón dice por
  qué no se puede agregar; igual si sus elementos todavía no dicen con qué se
  miden («⚖ Medir con…»).
- **Se guardan en el presupuesto** (`lineasMetrado` de la partida, en el
  documento con versiones): pasan por «Guardar», el servidor las valida (hasta
  500 por partida, medidas no negativas, sin líneas repetidas), quedan en el
  historial de la partida («Metrado manual: agregó «Dado de fundación» (Eje
  A-1), 4 × 1.20 × 1.20 × 0.50 = 2.88 M3.») y en el cuadro de conflicto si otra
  persona guardó antes. «Unir partidas repetidas» junta las líneas de todas
  las copias en la fila que queda.
- **«Exportar Excel detallado» y «Exportar PDF»** (`lib/presupuesto/memoriaExportar.ts`)
  sacan toda la memoria con la agrupación de la pantalla: una fila por grupo
  con su subtotal, los elementos y las líneas manuales, y el total
  consolidado. El Excel va elemento por elemento con su IFCGUID; el PDF junta
  los elementos iguales en una fila («COL-101 a COL-103 · 0.512 × 3»), como
  la pantalla.

- **Subpresupuestos** (SP: ESTRUCTURAS, ARQUITECTURA...) con **títulos**
  (capítulos) y **partidas**, con numeración automática (1, 1.1, 1.1.1...).
  Encima de la tabla están el selector de subpresupuesto (+, renombrar,
  eliminar) y las herramientas de filas: + Capítulo, editar, eliminar,
  copiar, cortar y pegar, ← → (sacar del capítulo o meterlo en el de arriba),
  ↑ ↓ y Al catálogo.
  Los títulos se contraen con ▼; la descripción y la unidad se editan con
  doble clic, y el **metrado con un clic** (Enter lo guarda y pasa al de la
  partida siguiente, como en una hoja de cálculo; Escape cancela). El metrado
  que sale del modelo 3D se cambia a manual desde la partida (✎). La celda que
  se está escribiendo, aquí y en el análisis de precios, se ilumina en
  amarillo.
- Una partida nueva se escribe o se **copia del catálogo** (con sus insumos y
  subpartidas). Es una copia: su APU se ajusta en el presupuesto sin cambiar
  el catálogo.
- **Al catálogo** (en las herramientas encima de la tabla): el camino de vuelta. Guarda en el catálogo de
  partidas la partida elegida, las de un título, las del subpresupuesto o todo
  el presupuesto, con su análisis, para usarlas en otros proyectos (por
  ejemplo las que creó el Asistente IA, que van solo al presupuesto). Los
  insumos que el catálogo no tiene se crean con el precio del presupuesto (y
  el mismo id); los que tiene conservan el precio del catálogo, y la ventana
  muestra el CU que tendrá allá. Una partida repetida (en cada piso) se guarda
  una vez, y las subpartidas que usa también pasan. Cada fila sale como
  **nueva**, **ya igual** o **distinta** de la del catálogo (la de origen, o una
  con la misma descripción y unidad): una distinta queda como está a menos que
  se elija actualizarla (conserva su código, OmniClass y diccionario si el
  presupuesto no los tiene) o guardarla como otra. Un código que ya usa otra
  partida o insumo del catálogo se deja vacío, con aviso. Después, las filas
  del presupuesto quedan enlazadas a esas partidas (hay que Guardar el
  presupuesto). El responsable de la EDT no pasa al catálogo.
- **Precios del presupuesto.** Al usarse por primera vez, cada insumo copia el
  precio del catálogo. Cambiar su PU (en un APU o en la Lista de insumos) lo
  cambia en todas las partidas de ese presupuesto. "Actualizar precios del
  catálogo" vuelve a traer los del catálogo.
- **Cálculo** (igual que en la referencia, verificado con sus cifras):
  - cantidad de una línea con cuadrilla = cuadrilla × jornada ÷ rendimiento
    para los insumos por hora (HH, HM), y cuadrilla ÷ rendimiento para los
    que se pagan por día o jornal (DIA, JR) (si escribes la cantidad, se
    recalcula la cuadrilla);
  - parcial = cantidad × PU, redondeado a 2 decimales (cantidades a 4);
  - una línea %MO = su porcentaje de la mano de obra de la partida, y una
    línea % = su porcentaje de la suma de las demás líneas (MO, MT, EQ, SC y
    SP, sin otras de porcentaje); su PU se calcula solo y su cantidad es el
    porcentaje;
  - una subpartida aporta su CU por la cantidad;
  - CU = MO + MT + EQ + SC + SP;
  - el parcial de una partida es metrado × CU, y un título suma sus partidas
    por columna;
  - CD (costo directo) es la suma del subpresupuesto.
- Al seleccionar una partida se abre abajo su **análisis de precios
  unitarios**, editable: rendimiento, jornada, cuadrillas, cantidades, PU,
  agregar insumo (buscador por nombre o código; si lo que escribes no existe,
  aparece un botón flotante **Crear Insumo** que abre el diálogo de nuevo insumo
  con el nombre ya escrito y, al aceptar, lo agrega a la partida), agregar subpartida (del
  presupuesto o del catálogo) o crear una nueva. Se impide una subpartida que
  se contenga a sí misma.
- **La mano de obra y los equipos por tiempo** (HH, HM, DIA, JR) se calculan
  solos con el rendimiento y la jornada: basta la **cuadrilla** (1 al
  agregarlos), y su cantidad aparece en gris, calculada, con la cuenta al
  pasar el mouse. Si se escribe la cantidad, se guarda la cuadrilla que la da,
  así sigue cambiando con el rendimiento y la jornada. Las líneas que tienen la
  cantidad escrita a mano (sin cuadrilla, por ejemplo de un Excel o de una
  versión anterior) se señalan con un aviso y **Calcular con cuadrilla** las
  pasa a la cuadrilla que da su cantidad de hoy; una cuadrilla de más de 20 se
  marca en amarillo (casi siempre es una cantidad escrita como cuadrilla). La
  jornada cambia lo que se paga por hora; lo que se paga por día depende solo
  del rendimiento.
- **Guardar** guarda el presupuesto entero (también con Ctrl+S). Si otra
  persona guardó entre tanto, no se pisa su versión: aparece un aviso para
  recargar (409 `version-conflict`). Al cerrar la página con cambios sin
  guardar, el navegador pide confirmación.
- **Lista de insumos**: todos los insumos sumados (metrado × cantidad,
  entrando en las subpartidas), por subpresupuesto o de todos, con PU e IU
  editables, total, PDF y Excel.
- **Gastos generales**: fijos y variables, por títulos con sus items, en
  formato General (cantidad × precio) o Personal (cantidad × % participación ×
  tiempo × precio). Muestra **PGG** = GG ÷ CD de todo el presupuesto.
- **Pie del subpresupuesto**: filas `variable = fórmula` con CD, **FGG**
  (factor de gastos generales = GG ÷ CD total) y las variables de las filas de
  arriba. Admite + − × ÷, paréntesis y `%`, y se evalúa con un intérprete
  propio, nunca con `eval`. Se puede aplicar a todos los subpresupuestos. El
  pie inicial es PGG = `CD * FGG`, UTI = `CD * 0.10`, ST, IGV = `ST * 0.18` y
  TOTAL, editable. También aparece al final de la grilla.
- **Exportar**: Excel con todos los subpresupuestos (con el desglose
  MO/MT/EQ/SC/SP y su pie), la lista de insumos y los gastos generales; PDF
  del subpresupuesto abierto con su pie.

### Metrado desde el modelo (visor)

En el panel del visor se elige una partida y se usan **⊕ Agregar selección** /
**⊖ Quitar selección** sobre los elementos seleccionados. Cada elemento se
guarda por su IFCGUID, con la misma regla que Propiedades: primero una
propiedad GUID y, si no hay, el id externo convertido.

"Metrado desde el modelo" decide cómo mide la partida:

- **Solo asociar**: la partida usa su metrado manual.
- **Conteo de elementos**.
- **Una propiedad numérica** de los elementos.

La app sugiere la propiedad según la unidad de la partida: M3 → volumen (el
neto primero), M2 → área, M/ML → longitud, KG → peso, y UND/GLB/PZA → conteo.
Las longitudes se pasan a metros. Si cambias la medición, se vuelven a medir
los elementos que estén en los modelos abiertos.

Cuando una partida mide sus elementos, su metrado en el presupuesto es la suma
y aparece con la marca **3D**. Cada elemento puede pertenecer a varias
partidas, por ejemplo concreto en M3 y encofrado en M2. La lista indica qué
partidas tienen elementos de la selección actual, y "Seleccionar sus elementos
en el modelo" los busca así:

1. por el GUID como id externo;
2. si no aparece, revisando los ids externos del modelo;
3. por último, leyendo una vez sus propiedades GUID.

El panel muestra el presupuesto **guardado**. Al guardar, se borran los
elementos de las partidas que ya no existen.

### Origen del metrado, memoria de cantidades y EDT

- **Origen del metrado.** En el diálogo de cada partida, "Origen del metrado"
  elige **Manual** (el metrado que escribes) o **Asociado al modelo 3D** (la
  suma de sus elementos). En la grilla, cada partida muestra una marca:
  **3D** (automático desde el modelo) o **Manual**; el panel de análisis
  también lo dice. Una partida en modo manual conserva sus elementos
  asociados, pero no toma el metrado de ellos. Si no se elige, la partida usa
  el modelo cuando mide sus elementos.
- **Memoria de cantidades.** El chip **3D** de una partida con elementos (o
  el botón «Memoria de cantidades» del panel) abre su memoria en el lugar de
  la tabla: los elementos agrupados por nivel, unidad estructural, clase IFC y
  material, con subtotales, su cantidad y su fórmula, y el total igual al
  metrado de la partida (un ajuste manual lleva la diferencia si el metrado es
  escrito). «‹ Volver a Presupuesto» regresa. Detalle en «Pantalla de la
  memoria de cantidades».
- **Columnas de la memoria (⚙ Configuración).** Siempre van primero los
  cuatro datos para agrupar (nivel, unidad estructural, clase IFC y material;
  ver «Datos para agrupar y desglose del metrado») y los dos datos del
  elemento (código y elemento; ver «Pantalla de la memoria de cantidades»). Además, administradores y
  editores eligen hasta 6 columnas propias, en el orden que quieran y con el
  título que quieran. Cada una puede ser:
  - una **propiedad del modelo**, elegida de la **lista de propiedades de los
    modelos cargados** en el visor (con su grupo, tipo y cuántos elementos la
    tienen), o escrita por su nombre si no aparece (sin importar mayúsculas ni
    tildes). Se lee al asociar los elementos en el visor y se guarda con ellos;
    tras cambiar las columnas, el botón **Actualizar los datos de la memoria
    desde el modelo** del panel del visor la vuelve a leer;
  - un **atributo de la app Propiedades** (se ve siempre el valor actual,
    con las fechas como DD-MM-AAAA);
  - el **IFCGUID** del elemento.

  De fábrica no hay columnas propias: solo los datos fijos del modelo.

  **Los datos del modelo no aparecen solos.** Se leen del modelo cuando los
  elementos se asocian. Los elementos asociados antes de elegir las columnas no
  los tienen: en el visor, ⚙ Columnas o el botón **"Actualizar la memoria de
  todas las partidas"** los lee de una vez (y el de cada partida, solo esa). El
  panel del visor siempre usa las columnas vigentes del proyecto, aunque las
  hayas cambiado después de abrirlo. Si todas las filas salen sin datos, el
  pie de la memoria lo avisa.

  **Actualizar todas las partidas desde Configuración.** En el menú del
  proyecto, ⚙ Configuración → *Columnas de la memoria de cantidades* tiene el
  botón **"Actualizar la memoria de todas las partidas"**. El menú no puede leer
  los modelos (Trimble solo da el visor 3D en su propio panel), así que el botón
  lo hace en dos pasos, como "Ver 3D": deja la tarea guardada para esa persona
  (`presupuesto_vistas.tarea = 'memoria'`, 30 minutos, una sola vez) y abre el
  visor con el modelo que tiene más elementos asociados. Al abrirse, el panel
  **Presupuesto** del visor ve la tarea y por sí solo: busca los modelos de todos
  los elementos asociados, **carga los que no estén cargados** (y espera a que
  terminen), lee las columnas elegidas de cada elemento, guarda la memoria en
  cada partida y **descarga los modelos que cargó** para dejar el visor como
  estaba. El botón del panel (con el número de partidas) hace lo mismo sin pasar
  por el menú. Guarda el presupuesto antes de pulsarlo: abrir el visor cierra el
  menú y los cambios sin guardar se perderían (la app lo avisa y no continúa).
  Los elementos que no se encuentran conservan sus datos; el resultado aparece
  en el panel (cuántos elementos, cuántos modelos se cargaron y cuáles no
  existen en el proyecto o no terminaron de cargar).

  **De dónde sale la lista de propiedades.** El menú del proyecto no ve el
  visor, así que la lista se lee **desde el panel Presupuesto del visor 3D**
  (botón ⚙ Columnas → "Leer las propiedades de los modelos cargados") y se guarda
  en el proyecto (`presupuesto_campos_modelo`). Desde ahí aparece en
  Configuración del menú del proyecto, para todo el equipo. La lectura rápida
  usa una muestra al azar de 2.000 elementos por modelo; una propiedad que casi
  ningún elemento tiene puede no aparecer, y para eso está la opción "Leer todos
  los elementos". Si cambian los modelos, se vuelve a leer.
- **Ver en 3D.** Cada fila de la memoria tiene **Ver 3D** y el encabezado
  **Ver todos en 3D**. Trimble no deja abrir el visor ya con elementos
  seleccionados desde el menú del proyecto (solo permite abrirlo con un modelo
  cargado), así que se hace en dos pasos: la app deja los elementos pedidos
  guardados para esa persona (`presupuesto_vistas`, duran 30 minutos y se
  usan una sola vez) y abre el visor con el modelo. Al abrir el panel
  **Presupuesto** del visor, este espera a que el modelo termine de cargar,
  selecciona esos elementos y acerca la cámara. Antes de salir hay que haber
  guardado el presupuesto (si no, la app avisa). "Seleccionar sus elementos en el
  modelo" también acerca la cámara.
- **Diccionario de la EDT.** Cada partida guarda **Descripción del trabajo**,
  **Criterios de aceptación** y **Responsable** (texto libre). Se editan en el
  diálogo de la partida y el panel de análisis muestra el responsable y un
  resumen de los otros dos.

### Importar desde Excel

"Importar Excel" descarga una plantilla con instrucciones y estas hojas:

- **Insumos**
- **Partidas**, con las columnas del diccionario EDT: Descripción del trabajo,
  Criterios de aceptación y Responsable (en blanco, borran el dato guardado; sin
  las columnas, se conserva).
- **Insumos de partida** (antes APU): una fila por insumo o subpartida de cada
  partida, con su cuadrilla o cantidad. Es lo que arma el análisis de precios
  de la partida; la hoja Partidas solo trae sus datos generales.
- **OmniClass**

También descarga el **catálogo actual** en el mismo formato, para editarlo en
Excel e importarlo de vuelta.

Al subir el archivo:

- Se reconocen los registros por código; si no tienen, por descripción +
  unidad. Los existentes se actualizan y los demás se crean.
- Las filas del APU reemplazan el análisis de su partida.
- Antes de importar, la app muestra cuántos registros son nuevos, cuántos se
  actualizan y cuántos quedan sin cambios, y qué filas tienen problemas (tipo
  inválido, insumo no encontrado, código repetido, subpartidas circulares...).
- Se envía por lotes de 1.000.

### Programación (Gantt)

El botón **📅 Programación (Gantt)** del encabezado cambia el presupuesto por su
programación. Se arma sola desde la EDT del presupuesto: cada subpresupuesto,
título y partida es una fila (con su número de fila, que es como se escriben
las predecesoras), y los títulos abarcan sus partidas. Usa lo que se ve en
pantalla, aunque el presupuesto tenga cambios sin guardar. La programación se
guarda aparte (botón **Guardar** o Ctrl+S, con su propia versión); al volver
al presupuesto los cambios sin guardar se conservan y la barra lo avisa.

**Rediseño (Trimble Modus), fase 1 (publicada).** La pantalla usa el mismo
diseño que el presupuesto:
- **Pestañas arriba**, las mismas del presupuesto: Presupuesto · Programación
  (Gantt) · Calendarios y Recursos ▾ (calendario laboral, valorizado y de
  insumos) · Control y Valor Ganado ▾ (línea base, avance, valor ganado, curva
  S). **⚙ Catálogos y Ajustes** tiene jornada y festivos, duraciones desde
  rendimientos, línea de balance y exportar a Excel.
- **Barra de estado:** guardada o con cambios sin guardar, la fecha de fin con
  sus días hábiles, la línea base con el último corte, y el aviso **«Regla del
  100 %»** (con EDT): en ámbar con las partidas sin asignar o asignadas de más
  y **Revisar**, que abre la ventana de la regla del 100 %; en verde cuando está
  completa. A la derecha **+ Paquete EDT** (abre el editor del paquete), **✦ Asistente
  IA** (con «Organizar la EDT»: proponer paquetes y secuencia) y **Guardar**, que solo se
  enciende con cambios. Quien solo consulta no ve esos tres botones.
- **Tarjeta «EDT (WBS) y Gantt»:** inicio y fecha fin del proyecto, escala
  **Días / Semanas / Meses** (más − y + para acercar), **Ruta crítica**,
  **Línea base** y **Más columnas**: por defecto se ven #, Ítem, Partida,
  Duración e Inicio; Fin, Predecesoras, Cuadrillas, Rendimiento, Metrado y
  Holgura aparecen con «Más columnas» (la elección se recuerda por proyecto).
- **Diagrama:** línea roja punteada **«Hoy: DD-MM-AAAA»**, los domingos y días
  no laborables en gris y los **festivos en rosado**, la fila elegida resaltada
  en azul claro, y una **leyenda** al pie.
Los cálculos (duraciones, enlaces, ruta crítica, calendario) no cambiaron.

**Fase 2 (publicada): validar la foto en Inspección 360° (con SQL, bloque 17).** Regla del
dueño: el inspector valida primero la foto, solo desde una foto validada se valida el estado de
sus elementos, y solo esos estados entran al corte de avance (ver «Con las fotos 360°» en Línea
base y control de avance, y «Validar la foto antes que los elementos» en Inspección 360°).

**Fase 3 (publicada): semáforo Inspección 360° en la tabla y en las barras (sin SQL).** En la
barra de estado, el botón **«● Semáforo Inspección 360°: Activo / Apagado»** enciende o apaga los
colores (se recuerda por proyecto en este navegador). Encendido, la tabla muestra la columna
**Avance 360°** y cada barra se pinta según lo que validó el inspector en las fotos 360° frente a
lo que la **línea base vigente** planea a **hoy**:

- **Verde «✓ 100 %»**: completa (todos sus elementos medidos ejecutados y validados).
- **Ámbar «65 %»**: en ejecución, igual o por encima de lo planeado.
- **Rojo «15 % Atrasada»**: por debajo de lo planeado.
- **Gris «Por iniciar»**: no debía empezar y no ha empezado.
- **Amarillo «Sin medir»**: tiene elementos, pero ninguno validado desde una foto validada.
- **Rayado azul «Sin vínculo 3D»**: ningún elemento del modelo ligado a la actividad ni de sus partidas en su ubicación.
- **«—»**: la actividad no está en la línea base vigente.

Dentro de la barra, lo validado va en verde y lo que falta en el color del estado, con el %
escrito si cabe; al pasar el cursor dice el % validado, el planeado a hoy, los elementos medidos y
la cobertura. **Es solo para mirar**: no guarda nada; el avance que se guarda sigue entrando por el
corte, que solo lee estados de fotos validadas. Sin datos, el aviso dice por qué (sin línea base,
sin fotos validadas…). Usa el mismo cálculo del corte (`avanceDeFotos`) y la regla
`semaforoProgramacion` de `lib/inspeccion-360/seguimiento.ts`; ruta
`GET /api/presupuesto/avance/semaforo?fecha=…&peso=…` (el peso de «En ejecución» es el último elegido
en Inspección 360°).

**Fase 4 (publicada): arrastrar las barras del Gantt (sin SQL).** Con permiso de edición:

- **Arrastrar la barra** cambia su inicio. Más tarde que lo que dan sus predecesoras queda como
  «no comenzar antes de» (columna Inicio); volver a la fecha de las predecesoras quita la fecha
  fija. Un domingo o festivo pasa al siguiente día hábil del calendario.
- **Arrastrar el borde derecho** cambia la duración: los días hábiles desde su inicio hasta el
  día donde se suelta (un sábado de media jornada cuenta 0,5; un día de descanso vuelve al último
  hábil; mínimo medio día).
- **El punto ● al final de la barra** la enlaza: se arrastra hasta otra actividad, que queda con
  esta como predecesora (antes se hacía arrastrando la barra misma).
- Mientras se arrastra, un contorno punteado muestra dónde quedaría («Inicio ≈ 07-12-2026 (+3 d)»).
- **Nada se mueve en silencio**: si la fecha es anterior a lo que permiten sus predecesoras (o al
  inicio de la programación), la barra no se mueve y el aviso dice cuál la detiene y desde qué
  fecha puede empezar. Lo que sí cambia se describe arriba con «Falta guardar»; nada queda
  guardado hasta pulsar **Guardar**. Quien solo consulta no puede arrastrar.

Reglas en `lib/presupuesto/arrastre.ts` (`moverInicio`, `estirarFin`, con pruebas).

**Fase 5 (publicada): modelo 3D en el panel derecho (sin SQL).** A la derecha del Gantt está el
panel **«Auditoría 3D y Avance 360°»** (se cierra con × y se vuelve a abrir con «◨ Panel 3D»; se
recuerda por proyecto). Al elegir una actividad en la tabla o en el Gantt, la pestaña
**«Modelo 3D (n)»** abre el visor de Trimble con sus elementos (los de sus partidas en su
ubicación, para las actividades de la EDT) pintados según lo validado en Inspección 360° hasta
hoy, solo desde fotos validadas:

- **verde** ejecutado, **ámbar** en ejecución, **blanco** sin iniciar, **azul claro
  transparente** sin estado validado (o pendiente de revisión, posible no conformidad o no
  verificable);
- arriba, **«Avance validado: 64.58 % · 24 elementos IFC»** (el % pesado por cantidad, como en
  el corte), y abajo la cuenta por color;
- los **puntos 360° que ven la actividad** como íconos azules en el modelo, con su código (C01…)
  y cuántos de sus elementos ve cada uno;
- herramientas **Orbitar, Panear, Encuadrar, Aislar** (oculta el resto) y **Rayos X** (el resto
  en gris transparente).

Es solo para mirar: no guarda nada. El visor abre con la primera actividad elegida y se queda
abierto al cambiar de actividad. Datos: `GET /api/presupuesto/avance/estados360?fecha=…` (solo
lectura de `i360_estados`, `i360_capturas`, `i360_puntos` e `i360_punto_elementos`); reglas en
`lib/presupuesto/visorActividad.ts` (con pruebas); pantalla en `components/presupuesto/VisorActividad.tsx`.

**Fase 6 (publicada): capturas 360° y tarjeta sincronizada (sin SQL).** En el panel derecho:

- **Pestaña «Capturas 360° (n)»**: las fotos listas de los puntos 360° que ven los elementos de
  la actividad, la más reciente primero (hasta 60), con su miniatura, punto, fecha y hora, quién
  la tomó y si ya está **✓ Validada por …** o **Sin validar**.
- **Tarjeta fija «Sincronizado con Inspección 360°»** debajo de las pestañas:
  - la **última foto validada** (miniatura, «Captura 12-12-2026 09:05 · LAB-TR1-P01-APTO03-C01»);
  - **adelanto o atraso frente a lo programado** en días hábiles (lo validado contra la parte de
    la duración que debía estar hecha al final de hoy) y la **holgura total** (0: ruta crítica);
  - el **metrado validado** (lo ejecutado completo y lo en ejecución por su %) frente al total,
    cuando los elementos tienen cantidad;
  - **«Abrir punto en visor 360° →»**: deja pedido el punto de esa foto (con los elementos que
    ve) y abre el visor; al abrir el panel **Inspección 360°** del visor, ese panel elige el
    punto, lleva la cámara al trípode y muestra su ficha con las fotos. El pedido usa el mismo
    encargo de «Resaltar en el modelo 3D» (bloque 16, dura 30 minutos), con el título
    «Punto 360° <código> · <actividad>», y lo hace la API de Inspección 360°: el servidor del
    Presupuesto no escribe en sus tablas.

Datos: `GET /api/presupuesto/avance/capturas360?puntos=…` (solo lectura de `i360_capturas` e
`i360_fotos`); reglas `ultimaValidada`, `adelantoDias` y `metradoValidado` en
`lib/presupuesto/visorActividad.ts` (con pruebas).

**Fase 7 (publicada): IA Predecesoras (sin SQL).** Tercera pestaña del panel derecho; el botón
**«✦ Asistente IA»** de la barra la abre (los paquetes y la secuencia desde cero siguen en
«Paquetes y secuencia desde cero…»).

- **«✦ Revisar la secuencia»** manda las actividades (toda la programación, o «Solo el grupo» de
  la fila elegida; hasta 150) con su duración, su grupo, si están en la ruta crítica y sus
  predecesoras actuales, y la descripción del proyecto (opcional, la misma del asistente de la
  EDT). Nunca van precios ni cantidades.
- La IA responde tres clases de sugerencia, cada una con su motivo en lenguaje de obra:
  **➕ Agregar enlace** (o **✎ Cambiar enlace**, que muestra «Hoy: CC+4 → propuesta: FC+2»),
  **➖ Quitar enlace** (solo enlaces que la actividad tiene) y **⚠ Aviso** (un orden dudoso o una
  cadena crítica apretada, sin cambio). El servidor descarta códigos que no existen, enlaces que
  ya están igual, repetidos y los que formarían un ciclo, salvo que la misma respuesta quite el
  enlace al revés (invertir un enlace es un par).
- **✓ Aceptar** aplica la sugerencia sobre la programación de ahora (si ya cambió, dice por qué no
  se puede, por ejemplo «Acepte primero la sugerencia de quitar el enlace al revés»);
  **✕ Descartar** no cambia nada. Lo aceptado queda en pantalla y entra con **Guardar**. Quien
  solo consulta ve la pestaña pero no pide la revisión.

Reglas en `lib/presupuesto/ia/secuencia.ts` (con pruebas); ruta
`POST /api/presupuesto/ia/programa/secuencia` (no guarda borradores: la decisión es en la
pestaña); pantalla en `components/presupuesto/IaPredecesoras.tsx`.

**Fase 8 (publicada): estados de la pantalla (sin SQL).** Con ella termina el rediseño de
Programación.

- **Cargando:** filas grises en la tabla y barras grises en el Gantt, a la altura final, para que
  nada salte cuando llega la programación.
- **Vacía:** si el proyecto nunca guardó programación, la tarjeta muestra «Este proyecto todavía
  no tiene programación» con **Generar EDT desde Presupuesto** (cada título un paquete y cada
  partida una actividad del 100 %, y abre la EDT), **Crear primer paquete manual** (un
  «PAQUETE 1» vacío para armar sus actividades) y el enlace «O programar siguiendo el esquema del
  presupuesto» (como antes). Quien solo consulta ve «Ver el presupuesto como programación». Nada
  queda guardado hasta pulsar Guardar.
- **Conflicto al guardar:** si otra persona guardó mientras usted editaba, sale el mismo aviso rojo
  del Presupuesto, actividad por actividad con «Antes / la otra persona / Usted»: duración,
  cuadrillas, «no comenzar antes de», predecesoras y, con EDT propia, nombre, paquete y partidas
  asignadas (nuevas y eliminadas incluidas); en rojo lo que los dos cambiaron distinto; el inicio
  del proyecto, la fecha fin objetivo, el calendario, el redondeo y la estructura EDT en «También
  cambió». **Recargar la suya** o **Guardar la mía encima** (dice antes cuántos cambios de la otra
  persona se pierden). Comparación en `lib/presupuesto/conflictoProgramacion.ts` (con pruebas).
- **Solo consulta:** sin «+ Paquete EDT», «Asistente IA», Guardar ni arrastre de barras; el modelo
  3D y las capturas 360° siguen abiertos.

#### Asistente IA de la Programación (un solo botón, 5 fases, sin SQL)

Maqueta en `docs/mock-programacion/ia-predecesoras.html`. El dueño pidió **un solo asistente**: el
botón **«✦ Asistente IA · N»** de la barra (N = propuestas sin decidir). Ya no hay pestaña
«IA Predecesoras»: con el botón encendido (morado) el panel derecho se llama **«✦ Asistente IA»** y
muestra el visor de la actividad, las propuestas y el cuadro para pedir otra revisión; al apagarlo o
cerrar el panel con × vuelve a «Modelo 3D» y «Capturas 360°».

1. **Barras de propuesta.** Cada propuesta sin decidir que mueve fechas se dibuja en el Gantt como
   una **barra morada punteada** debajo de la actividad (dónde quedaría). Cada tarjeta muestra lo
   de hoy tachado frente a lo propuesto: enlace, duración e «Inicio · fin» recalculados con la
   programación de ese momento (`vistaPrevia`). **✓ Aplicar en Gantt** la vuelve un cambio real en
   pantalla (la tarjeta queda «Aplicada ✓» y Guardar se enciende); **✕ Descartar** borra la barra.
   Una actividad que ya empezó (avance del último corte o validado en 360° mayor que 0) **nunca
   cambia de inicio**: la tarjeta lo dice y no deja aplicar. Los traslapes (FC−4) salen como
   «Traslape técnico».
2. **Cuadrillas.** La IA puede proponer el número de cuadrillas (1 a 20) de una actividad cuya
   duración sale del metrado; la tarjeta dice «Cuadrillas 1 → 2» y la duración y fechas nuevas.
   Nunca propone duraciones; si la duración está escrita a mano, avisa que hay que borrarla.
3. **Aviso «Sin vínculo 3D: N actividades · Filtrar».** Aparte de la regla del 100 % (que cuenta
   partidas sin actividad), cuenta las actividades sin elementos del modelo según el semáforo.
   «Filtrar» deja en la tabla y el Gantt solo esas actividades y sus grupos.
4. **Elementos del modelo para una actividad sin vínculo.** Con esa actividad elegida, la tarjeta
   **«Enlace BIM»** tiene «✦ Buscar sus elementos en el modelo»: carga los modelos de las otras
   actividades del mismo grupo, toma los **niveles** donde están sus elementos y, en esos niveles,
   los elementos **sin partida** agrupados por tipo IFC. A la IA solo van tipos, cantidades de
   elementos, niveles y nombres de ejemplo, y las partidas de la actividad (nunca precios); ella dice
   qué partida construye cada tipo. Los propuestos se pintan en **morado** en el visor del panel.
   **✓ Vincular N IFC** los guarda en cada partida por IFCGUID, medidos como mide la partida; si la
   partida no decía cómo, la tarjeta muestra antes la propiedad que va con su unidad (ML → longitud,
   M2 → área, M3 → volumen, UND/GLB → conteo) y se guarda con ellos. Es lo mismo que «Vincular» del
   Presupuesto: se guarda de una vez y queda en su historial. Los elementos que ya están en otra
   partida no se tocan. Después se recargan el semáforo y el visor: la actividad pasa a su estado
   real (por ejemplo «Por iniciar»). Si las otras actividades del grupo tampoco tienen elementos,
   lo dice y remite al Presupuesto o a «Con el modelo BIM».
5. **Pedir con palabras.** Desde el chat (abajo): ver «Chat con contexto». La revisión de la
   secuencia se pide con «✦ Revisar la secuencia», con el acceso rápido «Revisar ruta crítica» o
   desde una respuesta del chat que trate de la secuencia.

#### Chat del Asistente IA con contexto (5 fases, sin SQL)

Abajo del panel del asistente hay una **conversación**: las preguntas salen como burbujas y cada
respuesta como tarjeta morada con lo que la IA entendió que se pidió (**Partidas para la
actividad**, **Duración y cuadrillas**, **Visor 3D**, **Secuencia y ruta crítica** o
**Ingeniería**) y su costo.

- **Lee ahora.** Encima del cuadro de texto dice qué está leyendo la IA: la actividad elegida
  (duración, fechas DD-MM-AAAA, si está en ruta crítica y cuántas partidas tiene), los modelos
  cargados en el visor del panel y el calendario (por ejemplo «lun–sáb · 8 h · 18 festivos»).
- **Qué recibe la IA con cada pregunta** (`lib/presupuesto/ia/chatProgramacion.ts`, con pruebas):
  la actividad elegida con sus partidas (% y metrado), las demás actividades (duración, fechas,
  holgura, predecesoras), las partidas del presupuesto con % libre según la regla del 100 % (solo
  con EDT propia), el calendario y los nombres de los modelos cargados. **Nunca precios ni
  montos.** Actividades y partidas van rotuladas («actividad 1.2», «partida 1.2») porque las
  numeraciones coinciden. Si no cabe, se omiten primero las actividades más lejanas a la elegida.
- **Accesos rápidos:** «Sugerir partidas y cuadrillas» y «Calcular duración según 3D» preguntan
  por la actividad elegida; «Iluminar elementos en 3D» deja «Ilumina » en el cuadro para escribir
  piso, clase o tipo; «Revisar ruta crítica» pide la revisión de la secuencia, con propuestas
  aplicables en el Gantt.
- **Partidas para la actividad (fase 2).** Cuando la pregunta es qué partidas van en la actividad
  elegida, la IA nombra sus números y la respuesta trae una tabla: cada partida con lo **libre**
  para esa actividad (lo que no tienen las demás, más lo que ya tiene ella) y lo que **propone**,
  que es todo lo libre; cada % se puede bajar y cada partida desmarcar. Las que no se pueden se
  listan aparte con el motivo (no existe, número repetido en varios subpresupuestos, ya está al
  100 % en otras actividades o la actividad ya tiene todo lo libre). **«✓ Vincular partidas»** las
  agrega a la actividad en pantalla con la regla del 100 % y queda en el historial del paquete
  («Agregó» / «Cambió %»); se guarda con **Guardar**. La tarjeta va a la actividad que estaba
  elegida al preguntar. Solo con EDT propia: si cada partida es su propia actividad, lo dice.
  Reglas en `filasPropuestaPartidas` y `vincularPartidasChat` (`chatProgramacion.ts`), con pruebas.
- **Duración y cuadrillas (fase 3).** Con la duración de la actividad elegida, la IA recibe por
  partida el metrado de la actividad, el rendimiento por cuadrilla y día del análisis, la jornada y
  la cuadrilla del análisis («1 OFICIAL + 2 AYUDANTE», de sus insumos de mano de obra) y responde
  **solo el número de cuadrillas** (1 a 20). La tarjeta hace la cuenta de la programación: por
  partida, metrado ÷ (rendimiento × cuadrillas) en días del calendario, una después de otra, y el
  total redondeado como la programación; muestra cuadrillas y duración de hoy frente a lo propuesto
  y el inicio y fin. La **barra violeta punteada** del Gantt es la vista previa. **«✓ Aplicar
  duración al Gantt»** cambia las cuadrillas de la actividad en pantalla (la duración se recalcula)
  y se guarda con **Guardar**. Si la duración está escrita a mano, la tarjeta lo dice («15 d (a
  mano)») y no deja aplicar hasta borrarla; sin partidas con metrado y rendimiento, pide
  vincularlas. Es la misma propuesta «cuadrillas» de la revisión de la secuencia, pero se muestra en
  la tarjeta del chat y no en la lista. Cuenta en `desgloseDuracion` (`chatProgramacion.ts`), con
  pruebas.
- **Órdenes al visor 3D (fase 4, solo lectura).** «Ilumina las columnas del piso 2», «aísla la
  losa del piso 2», «solo los muros tipo M-15». La IA solo traduce la frase a un filtro (acción
  iluminar, aislar o seleccionar; niveles; clases IFC; trozos del tipo o nombre); la aplicación lee
  los elementos de los modelos cargados en el visor del panel (con `leerElementosModelo`, una vez
  por juego de modelos) y busca los que pasan el filtro con `filtrarElementos`
  (`lib/presupuesto/ia/filtroVisor.ts`, con pruebas): el nivel se reconoce por su nombre o por su
  número («piso 2» → «PISO 02», no «PISO 12»), la clase sin importar mayúsculas (IfcWallStandardCase
  cuenta como muro). La tarjeta **«Visor 3D»** dice cuántos encontró, de qué clase y tipo, y lo que
  no existe en el modelo con la lista de sus niveles; los pinta en **violeta** y encuadra, con
  **Aislar / Mostrar todo** y **↺ Restablecer vista 3D** (vuelve a los colores de la actividad). Los
  niveles, clases y tipos más comunes (con su conteo) van en el contexto de la IA para que use los
  nombres reales; se leen al pulsar «Iluminar elementos en 3D» o con la primera orden. Si el visor
  no tiene modelos, la tarjeta ofrece **«📁 Modelos…»**. A la IA nunca llega la lista de elementos y
  nada se escribe en el modelo.
- **Ruta crítica y secuencia (fase 5).** «Revisar ruta crítica» (o el botón «Revisar la secuencia
  con esta petición» de una respuesta de secuencia) pide la revisión de la secuencia que ya existía,
  con la frase como instrucción; la petición y el resultado quedan en la conversación («Revisé la
  secuencia: N propuesta(s) en la lista de arriba…»). Las propuestas que mueven fechas se ven como
  barra violeta punteada en el Gantt y se aplican o descartan una a una; nada se guarda sin Guardar.
- **Preguntas de ingeniería (fase 5).** Curado, desencofrado, secuencias, tolerancias, ensayos: se
  responden en texto con la práctica colombiana, y la IA pone aparte las normas que cita (NSR-10
  por título y capítulo, NTC por número), que salen como etiquetas con el aviso «verifique el
  numeral en la norma vigente y con el diseñador o la interventoría». No cambian nada. Si la respuesta trata de la secuencia trae **«✦ Revisar la secuencia con esta
  petición»**, que pide la revisión con propuestas (otra consulta, con su costo).
- La conversación **no se guarda**: se pierde al recargar. Se envían a la IA las últimas 12
  intervenciones para que entienda las preguntas de seguimiento. Usa el cupo del asistente
  (tarea «chat») y solo la usan quienes editan la programación.

Nada de la secuencia queda guardado hasta **Guardar** (el aviso de conflicto sigue igual). Quien
solo consulta no ve el botón del asistente. Reglas en `lib/presupuesto/ia/secuencia.ts`
(cuadrillas, traslapes, avance, instrucción y `vistaPrevia`) y `lib/presupuesto/candidatosBim.ts`
(niveles de referencia, candidatos, plan de vínculo y forma de medir), con pruebas; pantalla en
`IaPredecesoras.tsx` y `CandidatosBim.tsx`; la lectura del modelo es la misma de «Con el modelo
BIM» (`components/presupuesto/leerModelo.ts`).

- **Duración.** Si no se escribe, sale de **metrado ÷ (rendimiento ×
  cuadrillas)**. El rendimiento es por jornada de la partida (normalmente
  8 h) y se convierte a la jornada del calendario. Escrita a mano se ve en
  negrita; borrarla vuelve a la estimada. 0 días es un hito (rombo).
- **⏱ Estimar duración** muestra, partida por partida, la duración actual, la
  estimada y la que queda. Se elige el redondeo (días enteros, medios días o
  sin redondear) y si reemplaza también las escritas a mano.
- **Inicio y fin.** El proyecto tiene una fecha de **Inicio** y el **Fin** se
  calcula (con los días hábiles). **Fecha fin** es opcional: se marca con una
  línea morada y avisa si el proyecto termina después.
- **Predecesoras.** En la columna se escriben filas: `4` (fin-comienzo),
  `6CC+2` (empieza 2 días después de que empiece la 6), `9FF` (termina
  cuando termina la 9), `3CF`, y con **desfase negativo para adelantarse**:
  `5-1` empieza un día antes de que termine la 5. Se separan con `;`. Solo
  se enlazan partidas; no se aceptan ciclos ni filas inexistentes (el error
  aparece en la barra y en la celda). Doble clic en una partida abre su
  detalle, con las predecesoras en lista (partida, tipo, desfase), sus
  sucesoras, las cuadrillas y la fecha "no comenzar antes de".
- **Enlazar arrastrando.** En el diagrama, se pulsa el punto ● que sigue a la barra
  de una actividad (desde la fase 4 del rediseño; la barra misma la mueve) y se arrastra: sale una línea verde punteada y la fila de destino
  se resalta. Al soltar sobre otra partida, la primera queda como su
  predecesora **fin a comienzo** y aparece la flecha (si ya estaba enlazada,
  sería un ciclo o es un título, la barra de estado lo dice). Cerca del borde,
  el diagrama se desplaza para llegar a filas o días fuera de la vista.
- **Doble clic en una flecha** abre *Dependencia entre tareas*: De, Con, el
  **Tipo** (fin a comienzo, comienzo a comienzo, fin a fin, comienzo a fin) y el
  **Retardo** en días hábiles (con flechas; negativo para adelantarse), con
  **Eliminar**, **Aceptar** y **Cancelar**. Al pasar el ratón la flecha se
  resalta en azul.
- **Fecha fija.** Escribir una fecha en *Inicio* de una partida fija "no
  comenzar antes de" (📌); borrarla la quita.
- **Calendario laboral.** Horas de trabajo de cada día de la semana (un
  sábado de 4 h cuenta medio día), las horas que equivalen a un día de
  duración y los **días especiales**: festivos (0 horas) o días con otro
  horario, uno por uno. El botón **Festivos de Colombia** agrega los del año
  elegido (Ley Emiliani: los que se corren al lunes, y Semana Santa).
  El diagrama sombrea los días sin trabajo.
- **Ruta crítica.** Se calcula con el método de la ruta crítica (CPM), en horas
  de trabajo: holgura = inicio tardío − inicio temprano. **Mostrar ruta
  crítica** pinta de rojo las barras y los enlaces sin holgura; la columna
  *Holgura* dice cuántos días puede retrasarse cada partida.
- **📈 Curva S** semanal (lunes a domingo) o mensual: valor de cada periodo
  (barras) y % acumulado (línea), con su tabla, por subpresupuesto o de todo.
- **Calendario valorizado**: el parcial de cada partida repartido mes a mes (o
  semana a semana) según sus horas de trabajo en cada periodo; los títulos
  suman sus partidas y cada mes muestra su % del total.
- **Calendario de insumos**: cada insumo (de las partidas y sus subpartidas,
  también los "%MO") repartido mes a mes siguiendo a las partidas que lo usan,
  en **costo** o en **cantidades**.
- **Excel**: la programación, el calendario valorizado, el de insumos y la
  curva S en un libro; cada ventana exporta también lo suyo.

#### Paquete EDT: reparto de partidas por porcentaje (5 fases)

Cada actividad de la EDT propia es un «paquete»: hace un % de una o varias partidas del
presupuesto. Esta mejora muestra cuánto le toca y deja editarlo bajo la regla del 100 %.

- **«+ Paquete EDT»** abre el editor en el panel derecho para crear un paquete nuevo dentro
  del grupo elegido de la EDT (o el grupo del paquete elegido, o el primero). Los grupos
  (torres, pisos, zonas) se manejan con la **barra de la EDT** sobre la tabla; la propuesta de
  la IA está en el **Asistente IA** («Organizar la EDT»). Sin paquete elegido, la tarjeta de
  impacto dice cómo empezar.
- **Tabla «Impacto en el presupuesto»** en su propia tarjeta debajo del Gantt (separada unos
  3 mm): al elegir una actividad muestra cada partida con su cantidad total, el % del paquete,
  la cantidad que le toca, el monto, el **saldo** (lo que queda libre para otros paquetes) y los
  elementos IFC de la partida en la ubicación del paquete. Sin columnas de fechas: las fechas
  están en la EDT y en el panel.
- **Resumen del paquete** en el panel derecho (ahora de 380 px), bajo el visor: presupuesto
  asignado, avance 360° (pesado por monto), duración con sus fechas, predecesoras y la barra de
  cómo se reparte el monto; con «✎ Editar paquete» para quien edita.
- **Editor del paquete** (ocupa el panel): nombre, duración en días hábiles (vacía = estimada),
  «no comenzar antes de», fin calculado con el calendario (salta domingos y festivos) y varias
  predecesoras escritas como en el Gantt (`12CC+4; 15`). Cada partida en dos líneas con su %
  a la derecha y «Disp: % · monto · IFC»; al agregar una partida se propone todo su saldo
  libre. La tabla de abajo se recalcula mientras se edita y marca las filas «Sin aplicar».
- **Quitar una partida exige motivo** (borde rojo). Cada cambio del paquete queda en su
  `historial` (agregó, cambió el %, quitó con motivo, cambió duración/fechas/predecesoras,
  anuló, reactivó) con la fecha y quién; el servidor pone el nombre de quien guarda. Los
  `retiros` de la primera versión se siguen mostrando en el historial.
- **«Aplicar y sincronizar» guarda directo** con la versión de la programación; mientras el
  editor está abierto no aparece el «Guardar» de arriba. Si otra persona guardó antes, sale el
  aviso de conflicto y nada se sobrescribe. Si había otros cambios sin guardar (barras
  arrastradas), el editor avisa que se guardan junto con el paquete.
- **Regla del 100 %**: el editor no deja aplicar si alguna partida pasa de 100 % contando los
  otros paquetes, y el servidor rechaza un guardado que suba una partida por encima de 100 %.
  Las programaciones viejas que ya pasaban de 100 % se pueden seguir guardando mientras ninguna
  partida suba más (`lib/presupuesto/paquete.ts`).
- **Avance 360° pesado por monto**: en el panel, cada partida de la actividad pesa por su monto
  en ella y, dentro de cada partida, cada elemento por su cantidad (m² y ML no se suman). Es la
  misma regla del semáforo del Gantt; el corte de avance no cambia.
- La leyenda del Gantt muestra «Hoy: DD-MM-AAAA». Quien solo consulta ve la tabla y el resumen,
  pero no «Editar paquete».
- **Barra de arriba** (21-12-2026): a la derecha solo quedan «Más ▾», «+ Paquete EDT»,
  «✦ Asistente IA» y «Guardar». «Más ▾» guarda la línea base (con el último corte: % ejecutado
  frente a planeado y días de atraso) y los paquetes anulados.
- **Anular paquete…** (fase 4): pide motivo, saca el paquete del Gantt, libera el % de sus
  partidas y quita los enlaces que otros tenían con él. No se borra: queda en `anuladas` de
  la programación con el motivo, la fecha, quién y esos enlaces. «Más ▾ → Anulados (N)»
  lista los anulados y deja **↺ Reactivar**: vuelve con sus partidas y enlaces si su grupo de
  la EDT existe y la regla del 100 % lo permite. Un paquete con avance validado en 360° no se
  puede anular. Anular y reactivar guardan de una vez con la versión.
- **Pestaña «Historial»** del panel (fase 4): los cambios del paquete, el más reciente arriba,
  con DD-MM-AAAA, quién y motivo.
- **3D del paquete** (fase 5): con el semáforo apagado, el visor del panel pinta en azul
  Trimble todos los elementos del paquete (con el semáforo encendido siguen los colores del
  avance 360°). En el editor, «Vista previa 3D (N elementos IFC)» abre el visor con el
  paquete en borrador aislado y en azul; el número cambia al marcar o quitar partidas. Nunca
  se escribe en el modelo.
- **«📁 Modelos…»** en la barra del visor (panel y vista previa del editor): cuadro flotante
  que recorre las carpetas del proyecto (migas para volver) y muestra solo los archivos BIM
  (IFC, RVT, TRB, SKP, DWG, NWD…; `lib/presupuesto/archivosBim.ts`). Se marcan varios, de
  distintas carpetas, y «Abrir en el visor» los carga solo para verlos: no se vincula nada ni
  se escribe en Trimble. La ruta `GET /api/presupuesto/carpeta` usa el token de la persona.
- **SQL**: `presupuesto_guardar_programacion` ya no suelta los elementos del modelo ligados a
  un paquete anulado (se conservan para reactivarlo). Hay que volver a ejecutar
  `supabase/presupuesto.sql`; sin eso, anular un paquete suelta esos elementos.

### EDT de la programación: entregables, actividades y su enlace con el presupuesto

Como pide el PMI, cada estructura tiene su uso y aquí quedan **enlazadas, no
copiadas**:

- **Presupuesto (estructura de costos):** cuánto cuesta, por capítulos y
  partidas con su análisis de precios. No cambia.
- **EDT de la programación (WBS):** qué se entrega, por entregables y ubicación
  (torre, piso, zona). Sus nodos de abajo son los **paquetes de trabajo**, con
  su **responsable** (la cuenta de control) y su **ubicación en el modelo**
  (filtros sobre las columnas de la memoria de cantidades, por ejemplo Nivel =
  PISO 3).
- **Actividades:** cómo y cuándo. Cada una está en un paquete y hace un **% de
  una o varias partidas** (sin partidas: un hito, un curado o un trámite, sin
  costo). De ahí salen su **cantidad** (% del metrado), su **costo** (el
  parcial de la partida se reparte al centavo entre sus actividades) y su
  **duración estimada** (la suma de cantidad ÷ (rendimiento × cuadrillas) de
  cada partida, como si la misma cuadrilla las hiciera una tras otra; si
  trabajan en paralelo se escribe la duración).

**Barra de la EDT** sobre la tabla de Programación (desde 19-12-2026 reemplaza la ventana
«Estructura EDT», que ya no existe). Al principio la programación sigue el presupuesto (cada
partida es una tarea); **Crear la EDT de la programación…** (en la barra, o «Generar EDT desde
Presupuesto» en la pantalla vacía) la convierte: cada subpresupuesto y título pasa a ser un
**grupo** y cada partida un **paquete** del 100 % **con su mismo id**, sus enlaces y su duración,
así que la línea base, los cortes de avance y las marcas del visor siguen sirviendo. La barra
actúa sobre la fila elegida (lógica en `lib/presupuesto/barraEdt.ts`, con pruebas):

- **Atajos** sobre la fila elegida (con el foco en la tabla, no en un campo): **Alt+↑ / Alt+↓**
  suben y bajan, **Tab / Shift+Tab** escalan y desescalan, **F2** renombra.
- **+ Grupo** (torre, piso, zona) justo después del elegido, en su nivel, con el nombre listo
  para escribir; **+ Paquete** abre el editor del paquete en el panel.
- **✎ Renombrar** en la misma fila (Enter lo deja, Escape cancela); los grupos quedan en
  mayúsculas.
- **↑ / ↓** cambia el orden: un grupo entre los de su nivel, un paquete entre los de su grupo.
- **→ Escalar**: un grupo entra al grupo de arriba como su último subgrupo (2 → 1.2; otra vez →
  1.1.1); un paquete entra al último subgrupo de su grupo. **← Desescalar**: un grupo sale y queda
  justo después del suyo (1.1.1 → 1.2); un paquete pasa al grupo de su grupo. Un paquete nunca
  queda fuera de un grupo. Cuando un botón no aplica, su ayuda dice por qué.
- **Dividir por ubicación…** (abajo) dentro del grupo elegido.
- **Anular paquete…** pide el motivo y lo guarda de una vez (se reactiva en «Anulados»);
  **Eliminar grupo…** pasa lo que tiene al grupo de arriba (no en el primer nivel si tiene
  paquetes).
- **Catálogos** (en el encabezado de la tarjeta «EDT (WBS) y Gantt») abre el catálogo de partidas
  base del proyecto con su análisis de precios unitarios, sin salir de la Programación.
- Al elegir un **grupo**, el panel derecho muestra sus datos: nombre, responsable (cuenta de
  control), dentro de qué grupo va, los filtros de ubicación en el modelo y el **diccionario de la
  EDT** (PMI): qué se hace (alcance del trabajo) y cómo se recibe (criterio de aceptación). Se
  escribe a mano o lo deja la IA al analizar el modelo; la ficha de la actividad lo muestra.
- Todo queda en pantalla hasta pulsar **Guardar**.
- **Regla del 100 %:** cada partida debe quedar asignada completa y una sola vez.
  Muestra las que les falta y las que tienen de más (también como aviso en la
  barra de Programación) y crea actividades con lo que falta (en el paquete de
  su título del presupuesto si existe, o en SIN CLASIFICAR).
- **Dividir por ubicación** (fase 2): parte una o varias partidas en una
  actividad por ubicación. Las ubicaciones salen **del modelo 3D** (los
  elementos asociados a cada partida, agrupados por una columna de la memoria
  de cantidades, con el % de cada una por cantidad medida o por conteo; los que
  no tienen dato van a «(sin dato)»), o se **escriben a mano** (partes iguales).
  Crea un paquete por ubicación con su filtro del modelo (o los pone en el
  paquete elegido) y arma el **tren**: en cada piso una partida tras otra (fin a
  comienzo) y cada partida de un piso al siguiente, con días de espera. Las
  actividades que reemplaza entregan sus enlaces: lo que iba antes de ellas va
  antes del tren, y lo que venía después, después de su última actividad. Se
  puede invertir el orden (de arriba hacia abajo).
- **Ventana «✦ Asistente IA: Paquetes EDT y Secuencia» en 3 pasos** (21-12-2026): arriba los pasos
  «1. Modelo y EDT», «2. Asociar Partidas (IA)» y «3. Secuencia y 4D» (verde el hecho, azul el
  activo; se puede saltar a cualquiera); abajo «Cerrar», «← Atrás» y «Siguiente». El cuerpo tiene dos
  columnas: a la izquierda (42 %) el visor 3D, siempre a la vista, con los modelos, el selector
  «Por nivel | Por partida | Selección IA», la etiqueta de lo iluminado y «Aislar <nivel>» (solo
  muestra ese nivel; no escribe nada en el modelo); a la derecha el trabajo del paso con su propio
  desplazamiento. Paso 1: alcance, descripción, «Proponer» y la revisión de la propuesta, más la
  versión del modelo, el análisis de ubicación y las actividades por nivel. Paso 2: partidas de los
  paquetes, ficha de la actividad, elementos sin partida, cantidades y la tabla de tipos. Paso 3: la
  simulación 4D. Cambiar de paso no pierde lo que se lleva hecho.
- **Paso 2 «Asociar Partidas» por familia (21-12-2026, relación 1 a N):** los elementos del modelo se
  agrupan por familia con su nombre legible («Columna 40 x 40 cm», sin el id de Revit; sin nombre, la
  clase en palabras). Cada familia se despliega con sus partidas: las vinculadas («✓ Vinculada», o
  «✓ Vincular N más» si faltan elementos) y las propuestas, con «✓ Aceptar», «✎» y «✕», y al final
  «+ Agregar otra partida». «✦ Proponer partidas con IA» manda las familias (clase, nombre, cantidad,
  niveles y las partidas que ya tienen; nunca precios) y la IA propone las que faltan, marcadas «✦ IA».
  Al aceptar, los elementos que faltan quedan en esa partida por IFCGUID, medidos desde el modelo con
  la forma de medir de la partida (o la que sugiere su unidad si aún no tiene). El acero en kg se mide
  como volumen × cuantía (kg/m³): la IA la sugiere, la persona la confirma con ✎ y queda como la
  fórmula de medición de la partida; cambiarla después mide de nuevo todos sus elementos. Una partida
  que ya se mide de otra forma la conserva. Al pulsar una familia, sus elementos se iluminan en violeta
  en el visor.
- **Paso 2 con búsqueda en cascada (21-12-2026, fase 1 de 2: servidor e IA).** La IA ya no se bloquea
  cuando el presupuesto está vacío. Busca en este orden: partidas del presupuesto (P1, P2…), luego
  partidas del catálogo maestro de «Catálogos y Ajustes» (C1, C2…, enviadas como datos fijos, hasta 400
  de las más parecidas a las familias) y, solo si ninguna sirve, una partida nueva con descripción y
  unidad (por ejemplo «Instalación de guardaescobas», ML). Cada propuesta dice de dónde sale
  (`presupuesto`, `catalogo` o `nueva`). Se descartan los códigos inventados y las nuevas sin unidad.
  Instrucciones versión `familias-bim-co-2`.
- **Paso 2 con búsqueda en cascada (21-12-2026, fase 2 de 2: pantalla).** «+ Agregar otra partida» abre
  un buscador («Buscar en presupuesto o catálogo...») con tres grupos: **En Presupuesto**, **En Catálogo
  Maestro** (sin texto, primero las que se parecen al nombre de la familia; «zapata» y «zapatas» cuentan
  igual) y **Crear actividad sugerida** («+ Crear partida nueva "texto"», pidiendo la unidad). La lógica
  está en `lib/presupuesto/buscarPartidas.ts`. La columna «Sale de» muestra arriba el origen
  (Presupuesto, Catálogo, Propuesta IA, o Nueva si se escribió a mano) y debajo, en gris, cómo se mide.
  Las nuevas de la IA llevan la etiqueta violeta «Sugerida por IA (nueva)» y se aceptan, se editan con ✎
  (descripción, unidad y cuantía si va en kg) o se descartan con ✕. Arriba de la tabla, un aviso dice de
  dónde se está buscando («Sin partidas en Presupuesto. Buscando en el Listado Maestro…» o «Sin
  coincidencias en Presupuesto ni Catálogo. La IA propondrá actividades nuevas…»). Cuando hay partidas
  del catálogo o nuevas por aceptar, aparece «Las partidas del catálogo y las nuevas, al aceptarlas, van
  en: [capítulo]» (por defecto al final del primer subpresupuesto, sin capítulo). Al pulsar «✓ Aceptar»
  en una de ellas se crea primero en el presupuesto, que se guarda de una vez (la del catálogo con su
  análisis; la nueva sin análisis ni precio), y luego se ligan y miden sus elementos. Si la misma partida
  ya está en ese capítulo, no se crea otra vez: la fila dice «Ya está: ítem N» y los elementos se suman a
  esa fila. Si el presupuesto
  tiene cambios sin guardar, se avisa y no se crea nada. Si la partida se creó pero falla el ligado, la
  fila queda como partida del presupuesto, así que al reintentar no se crea dos veces.
- **Paso 3 «Secuencia y 4D» (21-12-2026):** a la derecha, un mini-Gantt de las actividades del alcance
  con sus fechas, las flechas de sus enlaces y la etiqueta «Duración total: N días hábiles» (cuenta los
  días con horas en el calendario de la programación); si cambió desde que se abrió la ventana, dice
  cuánto era, y las actividades que cambiaron salen en violeta punteado. Justo debajo del mini-Gantt, el
  reproductor 4D día por día (ver abajo), con su línea de tiempo naranja sobre el mini-Gantt: un clic en
  una fecha del mini-Gantt lleva la simulación a ese día. El
  botón del pie es «✓ Aplicar al Gantt»: aplica la propuesta del paso 1 si quedó pendiente y cierra; los
  cambios pasan al borrador IA (abajo).
- **Reproductor 4D día por día (21-12-2026, 3 fases):** un solo reproductor para el paso 3 del
  asistente y para la pestaña Programación. Recorre los días
  hábiles del cronograma, del primer inicio al último fin, saltando fines de semana y festivos del
  calendario: «▶ Play» / «⏸ Pausa», «⏮» (vuelve al día 1), una barra para ir a cualquier día, la
  etiqueta «Día 3 de 7 · 15-10-2026» y la velocidad (1x, 2x, 4x; a 1x cada día dura 0,7 s). La línea de
  tiempo, naranja y continua para no confundirla con la línea roja punteada de «Hoy», se desliza por la
  mitad de cada día y cruza los fines de semana sin saltar; el modelo solo se repinta una vez por día.
  Un clic en un día no laborable lleva al día hábil anterior. La lógica está en
  `lib/presupuesto/reproductor4d.ts` (con sus pruebas), el reloj en `useReproductor4D` y los controles en
  `BarraReproductor4D`.
  **En el paso 3 (fase 2):** recorre los días del mini-Gantt (las actividades del alcance), así que
  funciona aunque ningún elemento del modelo pertenezca todavía a una actividad: la línea avanza sobre el
  Gantt y un aviso dice que la vista 3D se activará en cuanto se vinculen elementos (o que falta leer un
  modelo). Con elementos vinculados, el visor de la izquierda muestra en cada día lo construido con sus
  colores, lo que está en ejecución en azul Trimble (antes naranja; el violeta ya marca los cambios de la
  IA) y lo que falta transparente u oculto (selector en la misma barra); bajo la barra, cuántos elementos
  van en cada estado y qué actividades están en ejecución. Reemplaza al reproductor por semanas que había
  debajo del visor. La regla de cada elemento sigue en `lib/presupuesto/simulacion4d.ts`
  (`actividadesDe4D`, `fechasDeElementos`, `actividadesEnCurso`) y la usa `useSimulacion4D`.
  **En la pestaña Programación (fase 3):** el botón «▶ Simulación 4D», junto a «✦ Asistente IA», abre
  el mismo reproductor sobre el Gantt (con ✕ para salir; el botón queda marcado mientras está prendido) y
  recorre todo el cronograma oficial, de la primera actividad con fechas a la última. El Gantt dibuja la
  misma línea naranja, con su fecha en la cabecera; un clic en las fechas de la cabecera lleva la
  simulación a ese día (el cuerpo del Gantt sigue sirviendo para arrastrar barras), y la vista se corre
  sola para no perder la línea. El panel derecho pasa a «▶ Simulación 4D»: el visor del panel carga los
  modelos de todos los elementos vinculados a las actividades y los pinta día por día con los mismos
  colores del paso 3 (`components/presupuesto/estilo4D.ts`, compartido), repintando solo los que cambian;
  el resto del modelo queda gris claro. Cada elemento toma las fechas de las actividades que hacen su
  partida en su ubicación —la misma regla de la vista de una actividad—, de la primera a la última
  (`fechasDeVinculados` en `simulacion4d.ts`). Mientras está prendida, elegir otra fila no cambia el
  panel; al salir, el visor vuelve a la actividad elegida sin recargarse. Sin elementos vinculados, la
  línea recorre el Gantt igual y el aviso dice que la vista 3D se activará cuando se vinculen.
- **Simulación 4D «Por secuencia» (22-12-2026, plan de 2 fases; fase 1, paso 3 del asistente):** una
  actividad sin duración escrita y sin partidas con cantidad y rendimiento toma 1 día por omisión
  (`esProvisional`: `estimada` y sin `estimacion`), así que el cronograma salía irreal (5 pisos en 5 días
  hábiles). Mientras al menos una actividad del alcance tenga duración provisional, el reproductor arranca
  «Por secuencia»: recorre pasos en lugar de días. Cada actividad toma un paso solo por sus predecesoras
  (sin predecesoras, el paso 1; tras una «fin a comienzo», un paso después; con otro tipo de enlace, el
  mismo paso; no cuentan duraciones ni desfases; `pasosDeSecuencia`), y cada paso se llama como el piso
  (nodo de la EDT de tipo «nivel») donde está la mayoría de sus actividades, o su paquete si no tienen piso
  (`nombresDePasos`); todo en `lib/presupuesto/secuencia4d.ts` con sus pruebas. El mini-Gantt cambia
  «Duración total» por «Secuencia constructiva provisional (duraciones por definir)» y sus columnas son
  «Paso 1… Paso N» con el piso (`miniGanttPasos`); la barra dice «Paso 3 de 5 · Piso 3», la línea lleva
  «P3», un clic en una columna lleva a ese paso y a 1x cada paso dura 1,2 s. El modelo se pinta por paso
  con la misma regla de siempre: cada actividad entra con su paso como inicio y fin (`filasPorPaso`, con
  claves «paso-00003» que se ordenan como los pasos), así que un elemento de varias actividades va de su
  primer paso al último. Bajo la barra, la nota «Las duraciones actuales son provisionales (1 paso por
  bloque) para validar únicamente el orden constructivo en 3D.». El selector «Por secuencia | Por fechas»
  de la barra (`useModo4D`) pasa solo a «Por fechas» cuando ya no queda ninguna provisional; si la
  persona lo cambia a mano, se respeta mientras la ventana esté abierta, y cambiar de modo vuelve al paso
  o día 1. «Por fechas» con provisionales avisa «N actividades sin duración real cuentan 1 día: estas
  fechas todavía no son reales.». El aviso violeta del mini-Gantt dice ahora «N nuevas o cambiadas en esta
  ventana», que es lo que cuenta (antes «cambiadas por la propuesta»). Sin cambios en Supabase.
  **En la pestaña Programación (fase 2):** la barra de «▶ Simulación 4D» trae el mismo selector, con la
  misma regla sobre todas las actividades del proyecto (arranca «Por secuencia» si al menos una es
  provisional; los pasos se nombran con los pisos de la EDT o, en una programación que sigue al
  presupuesto, con sus títulos). El Gantt conserva sus fechas, porque es la programación oficial: «Por
  secuencia» no dibuja la línea de fecha, sino que resalta en naranja claro las filas del paso actual (y
  un poco más claro los grupos que las contienen) y baja hasta la primera en cada paso (`paso4d` del
  Gantt). El modelo del panel se pinta por paso con la misma regla y el subtítulo del panel dice «paso por
  paso según el orden de las actividades». La nota de duraciones provisionales va bajo la barra; en «Por
  fechas» con provisionales, el aviso de cuántas cuentan 1 día. Al escribir la duración de la última
  provisional, la barra pasa sola a «Por fechas», salvo que la persona haya elegido el modo a mano.
- **Elementos ligados a cada actividad (22-12-2026, plan de 3 fases; fase 1):** una actividad podía
  tener elementos del modelo ligados directamente por IFCGUID (tabla `presupuesto_actividad_elementos`,
  que llena «Analizar el modelo»), pero el panel, el semáforo y la 4D solo miraban los elementos de sus
  partidas en su ubicación. Por eso una actividad hecha a mano sin partidas («1.2.1 columnas») salía con
  «Modelo 3D (0)» y «0 elementos IFC». Ahora rige una sola regla (`elementosDeTarea` en
  `lib/presupuesto/avance.ts`): los elementos de una actividad son los ligados a ella por IFCGUID más los
  de sus partidas en su ubicación; un elemento ligado a ella y de una de sus partidas cuenta en esa
  partida aunque esté fuera de su ubicación. Se aplica en el panel «Auditoría 3D y Avance 360°» (la
  cuenta de «Modelo 3D (N)» y «N elementos IFC», sus colores y el metrado validado), en el semáforo
  «Sin vínculo 3D» (servidor, `avanceDeFotos`) y en las dos simulaciones 4D (`fechasDeVinculados` y
  `fechasDeElementos`). Los ligados que no son de ninguna partida de la actividad no tienen costo: en el %
  pesan uno cada uno solo si la actividad no tiene elementos de partida; si los tiene, se ven pero no
  mueven el %. Los vínculos que deja el asistente se cuentan desde antes de «Guardar»
  (`vinculosPendientes` de `useProgramacion`) y se escriben al guardar; si la actividad solo existe en un
  borrador IA abierto, se conservan hasta «Autorizar cambios» y «Guardar». Ctrl+S ya no guarda mientras
  hay un borrador IA abierto, igual que el botón Guardar. Sin cambios en Supabase.
- **Elementos del modelo de cada actividad en el paso 2 del asistente (22-12-2026, fase 2):** el paso 2
  («Elementos y partidas de las actividades») abre con un bloque que propone, para cada actividad, los
  elementos del modelo leído que le tocan (`proponerElementos` en `lib/presupuesto/propuestaElementos.ts`):
  los de su nombre (cada palabra del nombre en la familia, la clase IFC en palabras o la actividad que les
  daría «Analizar el modelo»; singular y plural valen, y las palabras de sus grupos no cuentan, así que
  «Columnas piso 1» bajo «PISO 1» sigue siendo columnas) en el nivel que nombra su grupo de la EDT
  («PISO 1» ↔ el nivel «Piso 1»; «PISO 01» también). Si ningún grupo se llama como un nivel del modelo,
  valen todos los niveles y se dice. La propuesta sale por familia con una casilla para quitar la que no
  corresponda, «ver» (los selecciona en el visor), «✓ Ligar N» por actividad y «✓ Ligar todas las
  propuestas». Nada se liga sin ese clic. Al confirmar, los elementos quedan ligados a la actividad por
  IFCGUID (pendientes hasta «Guardar», que también se activa; sirve con actividades aún sin guardar) y las
  partidas que miden esos elementos entran a la actividad con su % por metrado; un % que la actividad ya
  tenía nunca se cambia aquí: si cambiaría, sale abajo para marcarlo. Lo ya ligado no se vuelve a
  proponer («ya tiene N»). La lista de partidas del paso 2 y la ficha de la actividad cuentan los vínculos
  sin guardar. «Descartar» del borrador IA devuelve los vínculos a como estaban al empezar el borrador.
  Sin cambios en Supabase.
- **Selección en los dos sentidos entre el Gantt y el modelo (22-12-2026, fase 3):** al elegir una fila,
  el visor del panel resalta los elementos de la actividad y deja el resto del modelo en Rayos X (gris
  transparente; el botón «◌ Rayos X» lo apaga), con la cuenta real en «Modelo 3D (N)». En sentido
  contrario, al tocar uno o varios elementos en ese visor, el Gantt busca sus actividades con la misma
  regla del panel (`actividadesDeElementos` en `lib/presupuesto/avance.ts`: ligados a ella por IFCGUID o
  de sus partidas en su ubicación, contando los vínculos sin guardar): elige la que empieza primero, abre
  sus grupos plegados (y apaga el filtro «Sin vínculo 3D» si la escondía), baja hasta la fila y corre la
  línea de tiempo para centrar su barra. Una franja sobre el Gantt dice en cuántas actividades está y
  tiene un botón por actividad («1.2.2 acero columnas · 16-10-2026») para saltar entre ellas; si no es de
  ninguna, lo dice. El IFCGUID del elemento tocado sale de lo que el visor ya ubicó, del id externo
  (modelos IFC) o de la propiedad IfcGUID (Revit) (`MapaGuids.guidsDe` en `lib/presupuesto/viewerMap.ts`).
  Con la simulación 4D prendida se marca la fila sin cambiar el panel; con el Asistente IA abierto no se
  busca (el asistente selecciona sus propios candidatos). Sin cambios en Supabase.
- **Ligar desde el panel de Programación (22-12-2026, plan de 2 fases; fase 1):** el visor del panel
  «Auditoría 3D y Avance 360°» tiene ahora «＋ Ligar» y «− Quitar», como «＋ Vincular» y «− Desvincular»
  del minivisor de Presupuesto (los dos visores abren Trimble con la misma pieza,
  `components/presupuesto/visorConexion.ts`). Una actividad sin elementos abre sola los modelos del
  presupuesto (los de `modelosBim`, hasta 5) y queda «ligando»: lo que se selecciona en el visor es para
  ella y el Gantt no salta a otras actividades; en una actividad con elementos, «＋ Ligar» sin nada
  seleccionado entra en ese modo, y «Terminar» lo apaga. «＋ Ligar (N)» liga por IFCGUID lo seleccionado
  que la actividad no tenía (`planLigar` en `lib/presupuesto/ligarActividad.ts`): si la actividad ya está
  guardada se escribe al instante en `presupuesto_actividad_elementos`; si es nueva, queda pendiente
  hasta «Guardar». «− Quitar» pide confirmación y solo quita lo ligado a mano (`planQuitar`); lo que llega
  por una partida se quita en Presupuesto. Con el borrador IA abierto los dos botones están apagados.
  Bajo el visor, «Partidas que miden los elementos ligados» propone las partidas de esos elementos, cada
  una con el % del metrado que son sus elementos ligados (`partidasDeLoLigado`); las nuevas salen
  marcadas, un % que la actividad ya tenía solo cambia si se marca, y nada entra sin «✓ Agregar a la
  actividad» (luego falta «Guardar»). **Ajuste de la regla de los elementos:** una actividad sin
  ubicación que tiene ligados algunos elementos de una de sus partidas toma de esa partida solo los
  ligados (antes tomaba todos). Así «columnas» con 12 columnas ligadas y el 25 % del concreto cuenta esas
  12, no las 48 de la partida; sin nada ligado de la partida, sigue tomándola completa
  (`elementosDePartidaEnActividad` en `lib/presupuesto/avance.ts`, que usan el panel, el semáforo, la 4D,
  la búsqueda del modelo al Gantt y la columna IFC de «Impacto en el presupuesto»). En la búsqueda del
  modelo al Gantt, si la actividad que se ve ya tiene el elemento tocado, el panel se queda en ella (para
  quitarlo, o ver las demás en la franja). Sin cambios en Supabase.
- **Columna «3D» en la tabla del Gantt (22-12-2026, fase 2):** junto a «Inicio», siempre visible (no está
  en «Más columnas»), cada actividad muestra cuántos elementos del modelo tiene: «◎ N» en azul, o «＋ 3D»
  en gris si no tiene ninguno («Sin 3D» para quien no puede editar). La cuenta usa la regla del panel
  (`cuentaElementosPorActividad` en `lib/presupuesto/avance.ts`), así que coincide con «Modelo 3D (N)».
  Los elementos se leen una vez al abrir la pestaña, en la misma lectura que usa la Simulación 4D (que ya
  no vuelve a leer al prenderla), y otra vez si cambian las actividades o sus partidas o se guardan
  vínculos; los vínculos sin guardar cuentan. Mientras se leen sale «…»; si la lectura falla, «?» con el
  motivo. Un clic en el chip elige la fila y abre el panel en «Modelo 3D»; con «＋ 3D» el panel abre el
  modelo del presupuesto listo para ligar. La tabla abre hasta 790 px de ancho para que quepan «3D» y la
  columna del semáforo. Sin cambios en Supabase.
- **Borrador IA en el Gantt (21-12-2026):** el asistente trabaja sobre una copia de la programación. Al
  cerrarlo con cambios, el Gantt muestra el borrador con una franja violeta «✨ Vista previa borrador IA
  activa» (cuántas filas nuevas, cambiadas y posibles duplicados) y tres botones: «Autorizar cambios»
  (pasa el borrador a la programación como cambios sin guardar; después «Guardar» los deja definitivos
  con el control de versión de siempre), «Volver a editar en IA» (reabre la ventana con el borrador, igual
  que «✦ Asistente IA») y «Descartar». Las filas nuevas o cambiadas salen en lavanda con «✨ Borrador IA» o
  «Cambio IA» y barras violeta punteadas; la leyenda dice «Borrador IA (pendiente)». Un paquete o grupo
  nuevo cuyo nombre comparte 60 % o más de las palabras con uno existente (sin tildes, artículos ni
  números) lleva «Posible similitud con N». Mientras el borrador está a la vista no se edita el Gantt ni
  se guarda; si se recarga la página, el borrador se pierde. Los elementos vinculados en el paso 2 sí
  quedan guardados al aceptarlos (con su historial).
- **✦ Proponer paquetes y secuencia** (fase 4; desde 19-12-2026 se abre desde el
  **Asistente IA** de la Programación, recuadro «Organizar la EDT», con el grupo elegido como
  alcance; «🏗️ Con el modelo BIM…» la abre con el visor y los pasos del modelo (con «📁 Buscar modelos…» para elegir los archivos en las carpetas del proyecto), y una
  pregunta del chat del tipo «organiza la EDT por pisos» ofrece el mismo botón): para las
  actividades de un alcance (hasta 150), el asistente propone el paquete de trabajo (una ruta
  dentro del alcance) y las predecesoras (FC, CC o FF con desfase en días) con
  la lógica constructiva colombiana. Se revisa fila por fila y se aplica lo
  marcado: crea los paquetes que falten, mueve las actividades y agrega (o
  reemplaza) las predecesoras, descartando las que cerrarían un ciclo. Queda
  como borrador en la evaluación del asistente (tarea «Secuencia
  (programación)»). Se envían nombre, unidad, cantidad, duración y paquete de
  cada actividad, sin precios.
- **🏗️ Modelos BIM: visor y lo que la IA va a recibir** (en la misma ventana;
  fase 1 de la secuencia con modelos BIM): el visor oficial de Trimble
  incrustado (`https://web.connect.trimble.com/?isEmbedded=true`, con la sesión
  del usuario: `embed.setTokens` e `embed.init3DViewer`) **sin su barra de
  herramientas ni sus paneles** (`ui.setUI` MainToolbar, SidePanel y
  DetailsPanel en "hidden"), así abre modelos de **Revit** e IFC (Trimble ya los
  convierte). Los modelos se eligen de la lista de la app: primero los que tienen
  elementos asociados a partidas (`GET /api/presupuesto/modelos-bim`) y luego
  todos los demás modelos del proyecto que el visor puede abrir
  (`viewer.getModels` cargados y sin cargar, «sin asociar»; `unirModelos`), y
  **Cargar y leer** los carga (`viewer.toggleModel`) y lee cada elemento: tipo,
  IFCGUID, su caja (altura) y su **nivel**, tomado de sus propiedades («Nivel»,
  «Level», «Nivel de referencia», «Restricción de base»…) o, si el modelo no los
  trae, agrupando los elementos por la altura donde empiezan (un nivel nuevo
  donde hay un salto de más de 0,80 m). Los niveles quedan de abajo hacia arriba.
  Cruza los elementos con las partidas del alcance por su IFCGUID y muestra la
  tabla **«Lo que la IA va a recibir»**: por nivel, cada partida con sus
  elementos y su cantidad, y los elementos sin partida por tipo (la IA
  propondrá su partida en la fase 2 y la persona la confirma). Colorea el modelo
  por nivel o por partida (gris: sin partida) y al tocar un elemento dice qué
  es, su nivel y sus partidas. **Selección en los dos sentidos:** tocar un
  renglón de la tabla selecciona y encuadra sus elementos en el visor (otro
  toque lo suelta); seleccionar elementos en el visor marca en amarillo los
  renglones donde están (y los trae a la vista). Lo mismo con las propuestas de
  la IA para los elementos sin partida: tocar una selecciona esos elementos. Nada se guarda en el modelo. Probado en Trimble
  Connect real con un modelo de Revit (10-12-2026).
- **Con el modelo BIM** (justo debajo del visor y sus botones de color, antes de
  la tabla; fase 2; aparece después de «Cargar y leer»):
  1. **Analizar el modelo: ubicación y EDT → Crear la EDT desde el modelo**
     (fase 3 de la reingeniería): ver más abajo.
  2. **Partidas de las actividades → Aplicar partidas a las actividades**
     (fase 4 de la reingeniería): ver más abajo.
  3. **Ficha de la actividad** (fase 5 de la reingeniería): ver más abajo.
  4. **Elementos sin partida → 🤖 La IA propone su partida**: los elementos sin
     partida se agrupan por tipo (clase IFC, con hasta 3 nombres de familia y
     tipo de Revit y sus niveles) y la IA elige para cada tipo una partida del
     presupuesto, solo de la lista, o ninguna, con una frase de por qué
     (`POST /api/presupuesto/ia/programa/partidas-bim`, prompt
     `partidas-bim-co-1`; sin precios ni cantidades). La persona revisa cada
     fila, la cambia si hace falta («Cambiada por ti») y **Asociar los
     marcados** vincula esos elementos a su partida por IFCGUID (cantidad
     vacía: se mide después desde el panel del visor). Solo toca elementos que
     no tenían partida.
  5. **Cantidades desde el modelo → Actualizar metrados**: al leer el modelo se
     guardan las propiedades numéricas de cada elemento; para cada partida con
     elementos se muestra la propiedad que la mide (la que ya usa, o la que
     sugiere su unidad: m³ volumen, m² área, m longitud, und conteo; se puede
     cambiar), la cantidad del modelo, la de ahora (en rojo si difiere) y los
     elementos sin el dato (`lib/presupuesto/cantidadesBim.ts`). Las marcadas
     guardan esa medición y la cantidad de cada elemento (sin perder su memoria),
     así su metrado queda «3D» y el presupuesto lo recarga solo. Las partidas en
     metrado manual se señalan. La formaleta de columnas suele no venir en el
     modelo (el área de Revit es la de toda la superficie): revisarla.
  6. **Actividades por nivel → Crear actividades por nivel**: cada partida del
     presupuesto con elementos en el modelo (tenga o no actividad todavía) se
     vuelve en una actividad por nivel, en un paquete
     por nivel (de abajo hacia arriba), con el % de sus elementos en ese nivel
     por su cantidad, o por número de elementos si no mide (nunca de la IA).
     Cada partida queda después de sí misma en el nivel de abajo (FC, 0 días).
     Los paquetes por nivel van dentro del alcance elegido, o arriba si no hay
     alcance; las actividades sin costo quedan como están.
  7. **Proponer** envía además los niveles del modelo de abajo hacia arriba
     (prompt `programa-co-2`): la IA los usa como paquetes de ubicación y
     respeta el orden de los pisos en las predecesoras. Al aplicar, la ruta que
     propone no repite el nombre del alcance ni el de sus padres (en ESTRUCTURA,
     «ESTRUCTURA > PISO 1» queda solo PISO 1).
  8. **Simulación 4D** (fase 3; desde el 21-12-2026 es el reproductor día por día
     del paso 3 del asistente): cada elemento toma las fechas de la actividad de
     su partida en un paquete con el nombre de su nivel (o, si la partida no está
     partida por nivel, de su primera a su última actividad;
     `lib/presupuesto/simulacion4d.ts`). El visor muestra lo construido con sus
     colores, lo que está en ejecución en azul Trimble y lo que falta transparente
     u oculto (a elegir); lo que no tiene actividad queda gris claro. Sigue la
     programación que está en pantalla, sin guardar nada.

**📐 Línea de balance** (fase 4): las ubicaciones hacia arriba (el primer piso
abajo) y el tiempo hacia la derecha; cada tipo de trabajo (la partida que hacen
sus actividades) es una banda que sube de piso en piso, con su avance del
último corte. Si dos bandas se acercan o se cruzan, esas cuadrillas se van a
estorbar. Se ven hasta 8 trabajos a la vez (cada uno conserva su color) y
también como tabla.

En el Gantt, la columna de la tarea se llama *EDT / actividad* y *Cantidad*; el
calendario valorizado, la curva S y el de insumos se filtran por el primer
nivel de la EDT y siguen a cada partida de cada actividad.

### Reingeniería programación ↔ presupuesto por IFCGUID (en construcción)

Plan aprobado el 14-12-2026 en 8 fases: el análisis del modelo 3D arma la EDT
(etapa › torre › nivel › sistema › actividad) y las partidas de cada actividad;
cada **actividad construye unos elementos del modelo (IFCGUID)** y cada partida
mide sus elementos, así que la parte de una partida que hace una actividad sale
sola: cantidad de los elementos de la partida que están en la actividad ÷
cantidad de todos sus elementos. Las actividades sin elementos conservan el %
escrito a mano (los dos esquemas conviven). Decisiones del dueño: etapa y torre
desde una propiedad del modelo o definidas a mano; una partida repartida entre
varias actividades; si el modelo cambia un reparto se avisa, no se cambia solo;
la actividad dura lo que su partida más lenta; diccionario por paquete; la IA
del presupuesto solo sobre las actividades que la persona elija.

**Fase 1 (base de datos):**

- Tabla `presupuesto_actividad_elementos` (proyecto, actividad, IFCGUID,
  modelo); un elemento puede estar en varias actividades. Al guardar la
  programación, `presupuesto_guardar_programacion` suelta los elementos de las
  actividades que ya no están. Rutas `PUT /api/presupuesto/actividades/elementos`
  (quien edita; la actividad debe estar en la programación guardada) y
  `POST /api/presupuesto/actividades/elementos/consulta` (cualquier miembro).
- Nodos de la EDT con `tipo` (etapa, torre, nivel, sistema, paquete) y
  `diccionario` del paquete (descripción del trabajo y criterios de
  aceptación); los nodos viejos siguen igual.
- Medición por **fórmula** con los datos de cada elemento (`campo = "@formula"`
  y columna `formula` en `presupuesto_mediciones`): p. ej. formaleta de columna
  `A - B * 2` con A = área total y B = área de sección. Solo letras como datos,
  + − × ÷ y paréntesis, evaluada sin `eval` (el mismo evaluador del pie del
  presupuesto); un elemento sin alguno de los datos queda sin cantidad y se
  avisa (`lib/presupuesto/actividadElementos.ts`).
- `partesPorElementos`: la parte de cada partida en cada actividad con
  elementos (por cantidad, o por número de elementos si la partida cuenta).
  La usa la ficha de la actividad (fase 5) a través de `partesDeActividades`.

Hay que volver a ejecutar `supabase/presupuesto.sql`; antes de hacerlo todo
sigue funcionando y solo las funciones nuevas piden actualizar las tablas.

**Fase 2 (ventana de fórmulas de cantidad):** en «Metrado desde el modelo»
(panel del visor) y en el paso «Cantidades desde el modelo» de la secuencia,
la lista de medidas tiene **«Fórmula con los datos del elemento…»**. Abre una
ventana flotante (`components/presupuesto/VentanaFormula.tsx`) con los datos
numéricos de los elementos: al tocar uno recibe una letra (A, B, C…) y entra en
la fórmula; se escribe el resto con + − * / y paréntesis (p. ej. formaleta de
columna `A - B * 2`, A = área total y B = área de sección). Debajo se ve el
resultado de cada elemento, el total y el metrado de antes; los elementos a
los que les falta un dato quedan sin cantidad y se avisa cuántos. «Usar
fórmula» no guarda nada solo: en el panel del visor, si la partida ya tiene
elementos, pide confirmar antes de volver a medirlos todos; en la secuencia,
la partida queda marcada y se guarda con «Actualizar metrados». La fórmula se
guarda con la medición de la partida y se ve como «Fórmula A - B * 2 (A =
Área, B = Área de sección)»; «Editar fórmula» la vuelve a abrir.

**Fase 3 (analizar el modelo: ubicación y EDT):** primer paso de «Con el
modelo BIM» (`components/presupuesto/AnalisisModelo.tsx`,
`lib/presupuesto/ubicacionBim.ts`). La **etapa** y la **torre** salen de una
propiedad de texto del modelo con pocos valores (la que se llame torre,
bloque, etapa o fase se elige sola), de un nombre escrito para todo el modelo,
o no se usan. El **nivel** es el que ya lee el visor y el **sistema** sale de
la clase IFC (cimentación, estructura, mampostería, cubierta, instalaciones,
carpintería, acabados, dotación, otros; un muro con «concreto» o
«estructural» en el nombre es estructura). Los elementos sin torre, sin etapa
o sin nivel no se ubican por adivinar: un aviso por cada caso, con «Verlos en
el modelo», obliga a decidir si se ponen en una torre/nivel que se escribe o
elige, o si quedan fuera de la EDT; mientras falte decidir, el botón no deja
crear. El **árbol propuesto** (etapa › torre › nivel › sistema › actividad)
muestra cuántos elementos tiene cada rama; tocar una actividad selecciona sus
elementos. **«Crear la EDT desde el modelo»** agrega, dentro del alcance
elegido o en la raíz, un nodo por etapa, torre, nivel y sistema (con su tipo;
el sistema con un diccionario inicial de trabajo y criterios de aceptación que
se edita) y una actividad por tipo de elemento (columnas, vigas, losas,
muros…), cada una después de la misma actividad del nivel de abajo de su
torre; lo que ya tenía la EDT no cambia y un segundo clic no la repite. Las
actividades nacen sin partidas (fase 4). Sus elementos se ligan por IFCGUID
**al guardar la programación** (el servidor solo acepta actividades
guardadas); si eso falla, la programación queda guardada, se avisa y «Guardar»
sigue activo para reintentar. El diccionario inicial es una plantilla fija por
sistema (no de la IA) y la secuencia entre sistemas la sigue ordenando
«Proponer».

**Reemplazar o agregar (23-12-2026):** antes, el árbol del modelo siempre se
agregaba debajo de lo que ya tenía la EDT, así que grupos viejos o de prueba
(«CONTRUCCION», «SDSSD») quedaban arriba, mezclados. Ahora, si en el lugar donde
va el árbol (toda la EDT en la raíz, o lo que tiene el grupo elegido) ya hay
grupos o paquetes, el paso 1 dice qué hay («2 grupo(s) (CONTRUCCION, SDSSD), sin
paquetes activos») y deja elegir: **«Reemplazar la EDT actual»** o **«Agregar a
la EDT actual»** (el comportamiento de antes). Viene marcado «Reemplazar» si en
ese lugar solo hay grupos vacíos, y «Agregar» si hay paquetes activos; para
reemplazarlos se elige y se confirma en un aviso que los lista. Al reemplazar,
los grupos de ese lugar se quitan (un grupo elegido queda, vacío, para recibir
el árbol); los paquetes que ya existían fuera del borrador IA **no se borran**:
pasan a anulados con el motivo «Reemplazada por la EDT del modelo», liberan su %
de cada partida y guardan los enlaces para reactivarlos; los que solo existían en
el borrador se quitan junto con sus elementos ligados pendientes
(`EVENTO_QUITAR_ELEMENTOS_ACTIVIDAD`). La regla está en
`lib/presupuesto/reemplazarEdt.ts` (`contenidoDelLugar`, `vaciarLugar`, con sus
pruebas). Todo ocurre dentro del borrador IA: nada cambia en la programación
hasta «Autorizar cambios» y «Guardar», y «Descartar» lo deshace. Un paquete
anulado cuyo grupo se quitó no se puede reactivar hasta volver a crear el grupo
(la misma regla de «Eliminar grupo»). Sin cambios en Supabase.

**Fase 4 (partidas de las actividades):** segundo paso de «Con el modelo
BIM» (`components/presupuesto/PartidasActividades.tsx`,
`lib/presupuesto/partidasActividad.ts`). Lee los elementos guardados de las
actividades y las agrupa por nombre (todas las «Columnas» de todos los pisos
juntas): cada tipo muestra sus elementos, cuántos no tienen partida («verlos»
los selecciona) y las partidas que ya los miden. Con **«+ Agregar partida»** se
le añaden partidas **del presupuesto**, **del catálogo** (se copia con su
análisis de precios) o **nuevas** (descripción y unidad, sin análisis); las del
catálogo y las nuevas van al **capítulo de destino** que se elige. Debajo, cada
actividad muestra la parte de cada partida: cantidad de los elementos de la
partida en esa actividad ÷ la de todos sus elementos (por número de elementos
si se mide por conteo o aún no tiene cantidades). «se agrega» entra al
aplicar; un % ya escrito que cambiaría se muestra «cambiar 30 % → 33,33 %» y
solo cambia si se marca; una partida escrita en la actividad sin ninguno de sus
elementos se señala para revisarla y no se quita. **«Aplicar partidas a las
actividades»**: (1) crea las partidas del catálogo o nuevas en el capítulo y
**guarda el presupuesto** (si el presupuesto tenía otros cambios sin guardar,
pide guardarlo primero y no hace nada; una partida que ya está en ese capítulo
no se crea otra vez, el chip dice «(ya en el capítulo: no se repite)» y sus
elementos se suman a esa fila); (2) liga a cada partida los elementos
del tipo que aún no mide, con la cantidad por su medición o la que sugiere su
unidad, y le pone esa medición si no tenía; nunca reemplaza una cantidad ya
ligada; (3) agrega las partidas y los % a las actividades. Después hay que
guardar la programación. Los precios no se tocan: las partidas nuevas quedan
sin análisis de precios para completarlo en el presupuesto.

**Fase 5 (ficha de la actividad):** tercer paso de «Con el modelo BIM»
(`components/presupuesto/FichaActividadBim.tsx`,
`lib/presupuesto/fichaActividad.ts`). También se abre desde el detalle de una
actividad en la EDT con **«🏗️ Ficha con el visor»** (abre el asistente con
los modelos y esa actividad). Se elige la actividad en la lista, o se
seleccionan elementos en el visor y se toca la actividad donde están. Muestra:

- Sus **elementos del modelo**: «Ver en el visor» los selecciona; «Añadir lo
  seleccionado» y «Quitar lo seleccionado» guardan en Supabase los elementos
  seleccionados en el visor (la actividad debe estar en la programación
  guardada). Los % no cambian solos.
- Por partida: cantidad, **% ahora**, **% por elementos** (cantidad de sus
  elementos en la actividad ÷ la de todos los de la partida; «a mano» si la
  actividad no tiene elementos), rendimiento y **días** = cantidad ÷
  (rendimiento × cuadrillas). Si el % difiere, **«Repartir esta partida por sus
  elementos»** lo pone en todas las actividades que tienen elementos de la
  partida (así la regla del 100 % no se rompe); las partidas que sus elementos
  tienen y la actividad no, se agregan con «Agregar y repartir». Una partida
  sin ninguno de sus elementos se señala y no se quita.
- **Duración por la partida más lenta**: las partidas de la actividad se hacen
  a la vez con sus cuadrillas, así que manda la que más días toma (resaltada).
  La estimación de siempre (suma de las partidas una tras otra) no cambia en
  ningún proyecto; «Usar N días» escribe esa duración en la actividad.
- Costo, cuadrillas, predecesoras y el **diccionario** del paquete más cercano.

**Dividir por ubicación cuida los elementos:** dividir partidas por ubicación
(en la EDT o «Crear actividades por nivel») reemplaza las actividades que solo
tenían esas partidas por otras nuevas; si alguna de ellas ya tiene elementos
del modelo, no se divide y se dice cuáles, para no perder sus elementos.

**Fase 6 (la IA propone las partidas que faltan):** en el paso «2. Partidas de
las actividades», cada tipo de actividad tiene una casilla 🤖. Con los tipos
marcados, **«🤖 La IA propone las partidas que faltan»** envía (ruta
`POST /api/presupuesto/ia/programa/partidas-faltantes`,
`lib/presupuesto/ia/partidasFaltantes.ts`, instrucciones
`partidas-faltantes-co-1`): el nombre del tipo, las clases IFC, cuántos
elementos, 3 nombres de ejemplo, las partidas que ya tiene, las partidas del
presupuesto (hasta 800) y las del catálogo (hasta 1.500, las más parecidas),
con la descripción del proyecto. **Nunca precios.** La IA dice qué le falta para
construir esos elementos completos (por ejemplo a unas columnas: acero y
formaleta), prefiriendo una partida del presupuesto, luego una del catálogo y
solo si no hay, una nueva con descripción y unidad; máximo 6 por tipo. El
servidor descarta códigos inventados, repetidas y las que el tipo ya tiene.
Cada propuesta sale con su origen y su motivo: **«+ Agregar»** la pasa a las
partidas elegidas del tipo (como si se hubiera escogido a mano) o se
descarta. Luego «Aplicar partidas a las actividades» hace lo de la fase 4: las
del catálogo llegan con su análisis de precios; las nuevas, sin análisis, y el
aviso final dice que se pidan en el Asistente IA, pestaña «Análisis (APU)»
(que ya filtra las partidas sin análisis y crea los insumos nuevos sin
precio). Cuenta en el cupo de la IA como la tarea «programa».

**Fase 7 (rendimientos de referencia):** botón **«Rendimientos de referencia»**
en la barra de arriba del presupuesto. Tiene dos pestañas:

- **Tabla de referencia.** Se carga desde Excel la tabla de la empresa, o una
  que se tenga permiso de usar (las de INVÍAS son de vías y no permiten uso
  comercial sin autorización). La hoja debe tener una fila de encabezados con
  *Descripción*, *Unidad* y *Rendimiento* (unidades por día); *Código*,
  *Jornada* (horas, 8 si falta) y *Cuadrilla* son opcionales; hay una
  plantilla para descargar. Cada carga lleva el nombre de su **fuente**, que se
  muestra junto al rendimiento. Antes de guardar dice cuántos renglones son
  nuevos, cuántos iguales y cuáles ya existen con otros datos: esos **solo se
  actualizan si se marcan**; las filas sin descripción, unidad o rendimiento
  se listan y no se leen. Una fuente no se borra: se **desactiva**. La tabla es
  del proyecto base (`presupuesto_rendimientos_ref`, por fuente y código, o
  descripción y unidad) y la modifican quienes modifican el catálogo.
- **Comparar con el presupuesto.** Para cada partida del subpresupuesto
  aparecen los renglones activos de la misma unidad (M2 = m² = mt2) más
  parecidos; se elige uno a mano o con **«🤖 La IA busca el renglón»** (ruta
  `POST /api/presupuesto/ia/rendimientos`, `lib/presupuesto/ia/rendimientos.ts`,
  instrucciones `rendimientos-ref-co-1`, hasta 40 partidas por vez). A la IA
  solo se le envían descripciones, unidades y fuentes, **nunca números**: dice
  cuál renglón es el mismo trabajo o ninguno, y el servidor descarta lo que no
  sea un renglón de esa partida. El rendimiento de referencia se lleva a la
  jornada de la partida (se compara por hora de trabajo) y la diferencia se
  **resalta cuando pasa del 10 %**. Nada cambia hasta que la persona marca la
  partida y pulsa «Usar el rendimiento de la tabla»; entonces el análisis
  muestra «Fuente: …» bajo el rendimiento, mientras no se cambie a mano. Cuenta
  en el cupo de la IA como la tarea «apu».

**Fase 8 (versión nueva del modelo):** el presupuesto recuerda qué versión de
cada modelo revisó una persona por última vez (`presupuesto_modelos_revisados`,
un historial: cada revisión es una fila). Al pulsar «Cargar y leer» en el visor
de la programación, arriba de los pasos de «Con el modelo BIM» aparece
**«Versión del modelo»**: por cada modelo, si está en la versión revisada (con
fecha y quién), si es una **versión nueva** o si es la primera revisión. Con una
versión nueva o la primera muestra, sin cambiar nada (lógica en
`lib/presupuesto/versionModelo.ts`):

1. **Elementos vinculados que ya no están en el modelo**, por partida y por
   actividad. Se marcan y «Quitar los vínculos marcados» los quita después de
   confirmar. Los que tienen **avance marcado** (elemento ejecutado) no se
   ofrecen: se conservan para no perder el avance.
2. **Partidas cuya cantidad cambia** con la versión (solo las que ya se miden
   desde el modelo), con la cantidad guardada y la nueva; se actualizan en el
   paso 5 «Cantidades».
3. **Actividades cuyo reparto cambiaría** (% antes y con esta versión, por
   partida); se aplica en el paso 2 o en la ficha de la actividad.
4. **Partidas con elementos que cambiaron de datos con el mismo IFCGUID**
   (17-12-2026): la memoria guardada al vincular (Tipo, Nivel…) frente a lo
   que dice esta versión, por ejemplo «2 elemento(s) Tipo: IfcWall →
   IfcColumn». Es la misma regla del aviso naranja del panel del Presupuesto
   (`cambiosDeDatosPorPartida`); se corrige allí con «⚖ Actualizar cantidades
   y datos» o desvinculando. Cuenta como cambio: la versión ya no se registra
   sola como revisada, y el resumen guarda cuántas partidas («datos»).

«Dar por revisada esta versión» la registra con un resumen de lo que había.
Una versión que no cambia nada se registra sola como revisada (si quien la abre
puede editar). Así se cumple la regla: si el modelo cambia el reparto, se avisa
y no se recalcula solo.

### Línea base y control de avance (valor ganado)

Tres botones de la barra de Programación:

- **Línea base**: congela la programación aprobada: las fechas, las horas, la
  duración y el costo de cada partida, título y subpresupuesto, con el
  calendario. Solo se guarda con el presupuesto y la programación guardados.
  Una sola es la **vigente** (contra ella se mide el avance); al reprogramar se
  guarda otra y las anteriores se conservan (no se borran) y se puede volver a
  medir contra cualquiera. La ventana compara la programación de hoy con la
  vigente (fin y costo). En el Gantt, **Ver línea base** dibuja bajo cada barra
  la de la línea base (gris), y cada barra se rellena con el % del último corte.
- **Avance**: los **cortes** de avance, uno por fecha. Un corte nuevo parte del
  anterior (el avance y el costo son acumulados). Por partida se escribe el
  **% real** o la **cantidad ejecutada** (se convierte en % con el metrado) y,
  si se lleva, el **costo real acumulado**. Al lado: costo, inicio y fin de la
  línea base, el **% planeado** a la fecha del corte, el valor ganado y el
  estado (sin iniciar, atrasada, al día, adelantada, terminada); los títulos
  suman sus partidas. Avisa si un % es menor que en el corte anterior. **Leer el
  avance del modelo 3D** trae, a la fecha del corte, el % que dan los
  elementos marcados como ejecutados en el visor (por cantidad medida, o por
  conteo si la partida no mide); se usa partida por partida o en bloque, siempre
  confirmándolo: nunca reemplaza lo escrito sin preguntar. Las partidas que no
  están en la línea base se pueden registrar, pero no cuentan en el valor ganado
  hasta guardar otra línea base.
- **📊 Valor ganado**: a la fecha de un corte, de todo el presupuesto, de un
  subpresupuesto o de un capítulo: costo de la línea base (**BAC**), valor
  **planeado (PV)**, **ganado (EV)** y **costo real (AC)**; **SPI** = EV ÷ PV y
  **CPI** = EV ÷ AC (con las partidas que tienen costo real), **SV**, **CV**,
  costo estimado al final (**EAC** = BAC ÷ CPI) y, con el **cronograma ganado**
  (la fecha en que la línea base preveía lo ejecutado), el **desfase en días
  hábiles** y la **fecha fin estimada** al ritmo actual. Lo que todavía no debía
  empezar no cuenta como atraso. Una lectura en palabras ("la obra va atrasada 5
  días hábiles y gasta más de lo previsto"), la **curva S planeada contra la
  real** (PV, EV y AC por semana o mes), la tabla de cortes y la tabla por
  capítulo. Se exporta a Excel.

**Con la EDT de la programación** (fase 3): la línea base guarda, de cada
actividad, qué % hace de cada partida con su costo, su ubicación en el modelo y
el responsable de cada paquete. «Leer el avance del modelo 3D» calcula el % de
cada actividad con los elementos de sus partidas **que están en su ubicación**
(las columnas del piso 3 solo cuentan para la actividad del piso 3). En **📊
Valor ganado**, «Ver por» muestra el mismo valor ganado **por la EDT** de la
programación, **por los capítulos del presupuesto** (cada actividad reparte sus
valores entre las partidas que hace) o **por responsable** (cuenta de control: el
paquete con responsable más cercano a cada actividad).

**Con las fotos 360°** (Inspección 360°, Fase 3 aprobada el 01-12-2026): en el corte,
«Leer el avance de las fotos 360° al …» calcula el % de cada tarea con los estados que una
persona validó en las fotos 360° tomadas hasta la fecha del corte (Ejecutado visualmente =
100 %, En ejecución = 25/50/75 % según lo elegido en Inspección 360°, No iniciado = 0 %),
ponderados por el costo planeado de cada elemento y solo con los elementos medidos; la
**cobertura** dice qué parte del costo de la tarea se midió. «Revisar N tarea(s) distintas en
las fotos» abre la lista de las tareas cuyo % difiere del corte (% del corte, % de las fotos,
elementos medidos, cobertura; en rojo las que bajarían el avance). Vienen marcadas las de
cobertura ≥ 50 %; la persona marca o desmarca, pulsa «Usar el % de las fotos» y nada se
guarda hasta «Guardar el avance». Presupuesto solo lee las tablas de Inspección 360°
(`lib/lecturas/inspeccion360.ts`, GET); ruta `GET /api/presupuesto/avance/fotos?fecha=…&peso=…`,
cálculo `avanceDeFotos` en `lib/inspeccion-360/seguimiento.ts`, pantalla
`components/presupuesto/AvanceFotos.tsx`. Las partidas nuevas que no están en la línea base no
se leen de las fotos.
**Desde el 14-12-2026 (regla del dueño)** solo cuentan los estados validados **desde una foto
que el inspector validó** (paso «✓ Validar foto» de Inspección 360°): los estados de fotos sin
validar, de fotos anuladas o puestos a mano antes de esta regla sin foto no entran al corte.
Sin fotos validadas, el corte lo dice («Todavía no hay fotos 360° validadas…»).

**En el visor 3D** (panel Presupuesto → *Avance de obra*): se seleccionan
elementos y se marcan como **ejecutados** un día, en la partida elegida o en
todas las partidas de esos elementos; si alguno ya estaba ejecutado con otra
fecha, pregunta si cambiarlos todos o marcar solo los pendientes. **Desmarcar**
los vuelve a pendientes. **Colorear** pinta el modelo (todo, o la partida
elegida) a una fecha: verde ejecutado, rojo pendiente y atrasado (su partida
debía terminar según la línea base), amarillo pendiente con su partida en
ejecución, gris pendiente que todavía no le toca; un elemento de varias
partidas toma la peor. El día de ejecución se guarda en la base de datos del
presupuesto, nunca en las propiedades del modelo.

### Asistente IA (fases 0 a 5)

El botón **🤖 Asistente IA** del encabezado abre el asistente. Usa Claude
(Anthropic) o Gemini (Google AI Studio) desde el servidor; la clave vive solo en Vercel. **Nada de lo que
propone entra al presupuesto hasta que una persona lo acepta.**

**Fase 5: preguntas** (pestaña *Preguntar*). Un chat sobre el presupuesto
abierto: qué capítulos y partidas pesan más, qué partidas no tienen análisis,
metrado o precios, cuánto pesa la mano de obra, qué insumos concentran el
costo, qué costos unitarios parecen fuera de lo normal. **Solo lee**: no cambia
nada. Con cada pregunta el navegador envía un resumen del presupuesto tal como
está en pantalla (capítulos y partidas con metrado, costo unitario, parcial y
su división MO/MT/EQ/SC/SP, notas como "sin análisis", el pie, los gastos
generales y la lista de insumos con precios), hasta 150.000 caracteres: si no
cabe, deja fuera las partidas y los insumos de menor valor y lo dice. El
resumen va como datos fijos (en caché entre las preguntas) y la conversación
(las últimas 12 intervenciones) como datos. Las partidas que menciona la
respuesta aparecen como enlaces que cierran el asistente y seleccionan la
partida (abriendo sus títulos). La conversación y la pestaña se conservan
durante la sesión del navegador.

**Fase 4: análisis de precios** (pestaña *Análisis (APU)*). Para las partidas
sin análisis (o todas) propone el **rendimiento**, las **cuadrillas** de mano
de obra y equipos que se pagan por hora o por día (la cantidad sale de
cuadrilla × jornada ÷ rendimiento, o cuadrilla ÷ rendimiento por día, como en
el editor de APU), las **cantidades** de
materiales y subcontratos con su desperdicio, y el porcentaje de lo que se cobra así
(%MO de la mano de obra, lo usual para la herramienta menor, o % de la
partida). Usa los **insumos del catálogo** y, como ejemplo,
hasta 3 **partidas parecidas del catálogo** que ya tienen análisis (por
palabras de la descripción y unidad), sin precios. Si falta un insumo
indispensable, lo propone como **nuevo**. Lo que el servidor acepta: solo
partidas pedidas, rendimiento mayor que 0, códigos del catálogo que se
ofrecieron, un insumo "nuevo" que el catálogo ya tiene se toma del catálogo,
la cuadrilla solo para MO y EQ por hora (HH, HM) o por día (DIA, JR), y si la
IA da una cantidad en su lugar se pasa a la cuadrilla que significa (se
descarta si da más de 100: era una cuadrilla escrita como cantidad); en
%MO o % la cantidad es el porcentaje (hasta 100); nada repetido; sin subpartidas (así
no hay ciclos). El navegador envía lotes de 3 partidas. Cada análisis llega
como borrador con su **confianza** y sus **supuestos**, y la revisión muestra
cada línea con los precios del presupuesto (o del catálogo), el **costo
unitario propuesto**, el actual si la partida ya tenía análisis (al aplicar se
reemplaza), el rango de las **partidas parecidas** con un aviso si queda por
debajo del 75 % de la más barata o por encima del 125 % de la más cara, y
cuántos insumos quedan **sin precio**. Se corrigen el rendimiento, las
cuadrillas y las cantidades, o se quitan líneas, y se **aplica** (los insumos
nuevos se crean una vez en el catálogo sin precio, si la persona puede
editarlo; si no, esas líneas no se agregan) o se **descarta**. Lo aplicado va
al presupuesto: después se guarda como siempre. Los precios nunca vienen de la
IA.

**Evaluar con el catálogo** (en la misma pestaña). Pide el análisis de
partidas del catálogo que ya lo tienen (al menos dos insumos y costo
unitario), sin mostrarle el suyo ni sus copias con la misma descripción, y
compara el costo unitario con los precios del catálogo. Elige siempre la
misma muestra repartida en el catálogo (6, 10, 20 o 30 partidas), así se
puede repetir al cambiar de modelo. Muestra el % de partidas con costo
unitario dentro de ±25 % (meta: 50 %), los insumos inventados (meta: 0) y las
que quedaron sin análisis (meta: 0). No guarda borradores; el uso queda en el
registro como "Evaluación".

**Fase 3: crear la EDT** (pestaña *Crear EDT*). Se describe el proyecto (por
ejemplo "edificio de vivienda estrato 6, 15 pisos, 4 apartamentos por piso, 2
pisos de comercio, sótanos de parqueadero") y se elige agrupar **solo por
capítulos** o **por capítulos y pisos** (con el número de pisos tipo, que se
lee de la descripción), el **detalle** (resumido o detallado) y el
subpresupuesto donde insertar. Primero propone los **capítulos** en orden de
ejecución, con la práctica colombiana; se pueden quitar, renombrar o marcar
"por piso". Luego propone las **partidas de cada capítulo**, una llamada por
capítulo, y **usa las partidas del catálogo** cuando corresponden: así llegan
con su análisis de precios. Las que no están en el catálogo quedan como
partidas nuevas sin análisis. Cada capítulo llega como borrador: se quitan o
corrigen partidas y se **inserta** al final del subpresupuesto (los capítulos
"por piso" se repiten bajo PISO 1, PISO 2...) o se **descarta**. Los metrados
quedan en 0. No pone precios ni metrados.

**Fase 2: insumos** (pestaña *Insumos*). Para las partidas sin análisis de
precios (o todas), revisa qué insumos necesitan (MO, MT, EQ, SC) contra el
catálogo: los que el catálogo ya tiene se señalan, y los que faltan llegan
como borradores con las partidas que los usan (si el mismo insumo sale en
varios lotes, se acumulan sus partidas). Se corrigen tipo, descripción y
unidad, y se **crean en el catálogo sin precio** (quien puede editar el
catálogo); el precio lo pone la persona. El análisis de cada partida se arma
en la fase 4.

El catálogo se envía como **datos fijos** que el proveedor guarda en caché
entre las llamadas de una tarea; si tiene más de 1.500 entradas, se envían las
que más se parecen a lo que se está trabajando.

**Fase 1: diccionario EDT.** Redacta la *descripción del trabajo* y los
*criterios de aceptación* de cada partida para el mercado colombiano:
terminología de obra de Colombia y referencias a la NSR-10, las NTC, el RETIE,
el RETILAP, el RAS (Resolución 0330 de 2017), la NTC 1500 y la NTC 2050, sin
inventar numerales ni valores que no sean seguros. El **responsable** no se
propone. Se eligen las partidas (este subpresupuesto o todo, y solo las que
no tienen texto) y un contexto opcional del proyecto. El navegador envía
lotes de 5 partidas, muestra el avance y el costo, y se puede cancelar. Cada
propuesta llega como **borrador** con su nivel de confianza (alta, media o
baja). En **Revisar diccionario** se corrige el texto si hace falta y se
**acepta** (pasa a la partida; después se guarda el presupuesto como
siempre) o se **rechaza**. Pedir de nuevo una partida reemplaza su borrador
pendiente.

**Qué se envía.** En el diccionario, número, descripción, unidad, capítulo y
OmniClass de cada partida, su texto actual y el contexto escrito. En crear la
EDT, insumos y análisis, además la descripción, unidad y tipo de los insumos y
partidas del catálogo, y los análisis de las partidas parecidas, **sin
precios**. En las preguntas, el resumen del presupuesto **con sus costos y
precios** (la pestaña lo advierte). Nunca nombres de personas ni correos. Los
textos van como datos: si una descripción trae instrucciones, el modelo las
ignora.

**Cupo (fase 0).** Lo fijan los **administradores del proyecto gestor** de la
plataforma (`PRESUPUESTO_IA_PROYECTO_GESTOR`, por ejemplo tu MANAGER
PROJECT), no los clientes. Por proyecto se define si está **habilitado**, el
**cupo mensual del proyecto** y el **cupo mensual por persona**, en pesos
colombianos. Hay valores por defecto para los proyectos sin cupo propio y la
**TRM** con que se pasa el costo del proveedor (en dólares) a pesos. El mes
se cuenta en hora de Colombia. Aviso al 80 % y bloqueo al 100 %: antes de
cada lote se calcula su costo máximo y no se envía si supera lo que queda.
Sin configurar, el asistente está **apagado**. Desde el proyecto gestor (o desde cualquier proyecto, si eres administrador del gestor) la pestaña **Uso y cupo → Administrar cupos** tiene: el cupo del proyecto abierto, **Habilitar otro proyecto** pegando su dirección de Trimble Connect o su id, la lista de **proyectos con cupo propio** con lo gastado en el mes (editable en la misma fila) y los valores por defecto con la TRM. El cupo es por proyecto, no por persona: en un proyecto habilitado lo usan sus administradores y los editores del presupuesto, cada uno con el tope mensual por persona.

**Registro.** Cada llamada queda en `presupuesto_ia_uso`: fecha, persona,
tarea, modelo, partidas, tokens, costo en dólares y en pesos con la TRM
usada, versión de las instrucciones y resultado (correcto, error, rechazado
por la IA o incompleto). La pestaña **Uso y cupo** muestra las barras del
cupo, las últimas 50 solicitudes y la **evaluación por tarea** (crear EDT,
diccionario, insumos, análisis): cuántos borradores se aceptaron sin cambios,
con cambios o se rechazaron (la meta del diccionario es al menos 70 %
aceptados sin cambios; en Crear EDT, "con cambios" es que se quitaron o
corrigieron partidas antes de insertarlas; en Análisis, que se cambió el
rendimiento, una cuadrilla o una cantidad, o se quitaron líneas). Lo aplicado
se compara con lo propuesto sin importar el orden de las claves (la base de
datos, jsonb, no lo conserva). Las preguntas quedan en el registro con sus
primeras palabras.

**Protecciones (fase 5).**

- Cada persona puede hacer hasta **20 solicitudes por minuto** en un proyecto
  (429 `ia-frecuencia`): un ciclo que se descontrole no agota el cupo. El
  navegador no reintenta por cupo ni por frecuencia; sí una vez, a los 6
  segundos, cuando el proveedor está ocupado o limitado.
- Antes de cada llamada: permiso de edición, clave del proveedor, asistente
  habilitado, cupo y costo máximo de la llamada contra lo que queda.
- Todo lo que llega del navegador se valida (tamaños, números, códigos) y todo
  lo que responde el modelo se vuelve a validar antes de mostrarlo o
  guardarlo.
- Para apagar el asistente en un proyecto, se desmarca **Habilitado** en su
  cupo; para apagarlo en toda la plataforma, se quita la clave del proveedor en
  Vercel y se vuelve a desplegar.

**Proveedor y modelo.** La app funciona con dos proveedores detrás de la
misma interfaz y usa el que tenga clave en Vercel (Anthropic primero si hay
las dos; `PRESUPUESTO_IA_PROVEEDOR` lo fuerza):

- **Anthropic (Claude):** `claude-opus-5-5` por defecto, con esfuerzo bajo,
  salida estructurada (JSON Schema), instrucciones en caché y respaldo
  automático del proveedor si un filtro de seguridad rechaza la solicitud
  (`fallbacks: "default"`).
- **Google AI Studio (Gemini):** `gemini-3.8-flash` por defecto, con
  razonamiento bajo y salida en JSON con el mismo esquema. Tiene **nivel
  gratuito** con límites de solicitudes por minuto y por día (los muestra AI
  Studio); en ese nivel **Google puede usar lo enviado para mejorar sus
  productos**, así que sirve para pilotos con datos no confidenciales. En el
  nivel de pago no. Si Google falla de su lado (errores 500/503), el servidor reintenta dos
  veces y, si sigue fallando o si el modelo se queda sin cuota (429), prueba una
  vez con `gemini-3.5-flash-lite` y una solicitud más sencilla (`PRESUPUESTO_IA_MODELO_RESPALDO` lo cambia; `no` lo
  apaga). El registro de uso dice qué modelo respondió, y los errores muestran
  el mensaje de Google.

`PRESUPUESTO_IA_MODELO` cambia el modelo (por ejemplo `claude-sonnet-5-5`
o `gemini-3.5-flash-lite`); su nombre también elige el proveedor. El costo
usa el precio de lista del modelo que respondió; en el nivel gratuito de
Google no se cobra, pero el cupo cuenta ese valor de referencia para seguir
limitando el uso. Google anunció que los precios de 3.8 y 3.6 Flash se
duplican el 01-01-2027.

### Permisos

| Acción | Quién |
|---|---|
| Ver el presupuesto, los catálogos y los elementos asociados | Cualquier miembro del proyecto |
| Usar el asistente IA (también las preguntas) y revisar sus borradores | Administradores del proyecto y los editores del presupuesto |
| Fijar los cupos del asistente IA y la TRM | Administradores del proyecto gestor de la plataforma |
| Editar el presupuesto y su programación, y asociar elementos en el visor | Administradores del proyecto y los **editores** (personas o grupos) que elijan en ⚙ Configuración |
| Guardar líneas base, registrar el avance y marcar elementos ejecutados | Los mismos (los demás miembros consultan el avance, el valor ganado y los colores del modelo) |
| Editar los catálogos | Administradores y editores del proyecto **dueño** de los catálogos (la base) |
| Elegir editores y base | Administradores del proyecto |

### Esquema de la base de datos

[`supabase/presupuesto.sql`](supabase/presupuesto.sql) (se puede volver a
ejecutar sin perder datos):

| Tabla / función | Contenido |
|---|---|
| `presupuesto_config` | Por proyecto: base de catálogos y editores |
| `presupuesto_insumos`, `presupuesto_partidas` | Catálogos, por `base_id` (el proyecto dueño); código único por catálogo; el APU es `componentes` (jsonb) |
| `presupuesto_omniclass` | Códigos OmniClass importados |
| `presupuesto_documentos` | El presupuesto de cada proyecto (jsonb) con su `version` |
| `presupuesto_elementos` | IFCGUID + modelo + cantidad por partida (`item_id`) |
| `presupuesto_mediciones` | Qué mide cada partida (propiedad, conteo o nada) |
| `presupuesto_resumen_elementos` | Vista: elementos y suma de cantidades por partida |
| `presupuesto_modelos_usados` | Vista: modelos (archivos) de los elementos asociados y cuántos elementos tiene cada uno |
| `presupuesto_guardar_insumos` / `_partidas` | Guardan lotes; una fila con el id de otro catálogo no se toca |
| `presupuesto_guardar` | Guarda el presupuesto si la versión coincide y limpia los elementos de partidas borradas |
| `presupuesto_programacion` | La programación (Gantt) de cada proyecto (jsonb: inicio, fecha fin, calendario, redondeo y, por partida, duración, cuadrillas, predecesoras y fecha fija; o, con la EDT propia, sus nodos y sus actividades con sus asignaciones) con su `version` |
| `presupuesto_guardar_programacion` | Guarda la programación si la versión coincide |
| `presupuesto_lineas_base` | Las líneas base de cada proyecto (jsonb con las filas congeladas), una vigente; no se borran |
| `presupuesto_crear_linea_base` / `presupuesto_usar_linea_base` | Guardan una línea base nueva (queda vigente) / cambian la vigente |
| `presupuesto_avance` / `presupuesto_guardar_avance` | Los cortes de avance (por fecha: % acumulado y costo real de cada partida) con su `version` |
| `presupuesto_elementos.ejecutado` | El día en que se ejecutó cada elemento para su partida (marcado en el visor) |
| `presupuesto_resumen_ejecucion` | Por partida: elementos y cantidades ejecutadas hasta una fecha |
| `presupuesto_ia_cupos` | Cupo del asistente IA por proyecto (`_global`: valores por defecto y TRM) |
| `presupuesto_ia_uso` | Registro de cada llamada al modelo: persona, modelo, tokens, costo USD y COP, resultado |
| `presupuesto_ia_borradores` | Propuestas de la IA con su estado (pendiente, aceptado, rechazado, reemplazado), si se editaron y quién decidió |
| `presupuesto_ia_gasto` / `presupuesto_ia_gasto_proyectos` | Lo gastado en el mes por un proyecto y una persona, y por cada proyecto |
| `presupuesto_ia_resumen_tareas` | La evaluación de los borradores de cada tarea |

RLS está activado y sin políticas: solo el servidor, con la clave de
servicio, lee y escribe.

### API

Todas las rutas usan `?projectId=` y el token del usuario
(`Authorization: Bearer`).

| Método y ruta | Uso |
|---|---|
| `GET /api/presupuesto/estado` | Configuración y qué puede hacer el usuario (`canEdit`, `canEditBase`) |
| `PUT /api/presupuesto/config` | `{ baseProjectId?, editores?, memoriaColumnas? }` (base y editores: administradores; columnas de la memoria: editores) |
| `GET /api/presupuesto/contactos` | Personas y grupos para elegir editores (administradores) |
| `GET /api/presupuesto/atributos` | Atributos de la app Propiedades y propiedades de los modelos (última lectura del visor) para elegir columnas de la memoria de cantidades |
| `POST /api/presupuesto/memoria` | Pedir al panel del visor que actualice la memoria de todas las partidas; responde `{ modelId, modelos, elementos }` (el modelo con que abrir el visor). Solo administradores y editores; 400 si no hay elementos asociados |
| `PUT` / `GET /api/presupuesto/vista` | Pedir ver elementos en 3D `{ itemId, elementos: [{ ifcGuid, modelId }] }` / recogerlos una vez (cualquier miembro, solo los suyos) |
| `PUT /api/presupuesto/campos-modelo` | `{ modelos, campos: [{ key, label, group, kind, count }] }`: guarda las propiedades leídas de los modelos cargados (editores) |
| `GET /api/presupuesto/catalogo` | Insumos, partidas y códigos OmniClass de la base |
| `POST /api/presupuesto/catalogo/insumos` · `.../partidas` · `.../omniclass` | Crear o actualizar en lote (hasta 1.000 por envío) |
| `DELETE /api/presupuesto/catalogo/insumos/{id}` · `.../partidas/{id}` | Eliminar (409 `in-use` si se usa) |
| `GET` / `PUT /api/presupuesto/documento` | Leer / guardar `{ doc, version }` (409 `version-conflict`) |
| `GET /api/presupuesto/ia` | Estado del asistente: disponible, permisos, cupo del mes, registro de uso y evaluación |
| `PUT /api/presupuesto/ia/cupo` | `{ proyecto?, global? }`: cupos y TRM (solo administradores del proyecto gestor) |
| `POST /api/presupuesto/ia/edt` | `{ contexto, partidas }` (hasta 12): propone el diccionario EDT; responde los borradores, el costo y el cupo (402 si no alcanza el cupo) |
| `POST /api/presupuesto/ia/estructura/capitulos` | `{ descripcion, agrupacion, detalle }`: los capítulos de la EDT |
| `POST /api/presupuesto/ia/estructura/partidas` | `{ descripcion, agrupacion, detalle, capitulo, otros, catalogo }`: las partidas de un capítulo, guardadas como borrador |
| `POST /api/presupuesto/ia/insumos` | `{ contexto, partidas, catalogo }`: insumos de un lote; los que faltan quedan como borradores |
| `POST /api/presupuesto/ia/apu` | `{ contexto, partidas, catalogo, evaluar? }` (hasta 6 partidas, cada una con hasta 3 parecidas): el análisis de precios de un lote, guardado como borrador (con `evaluar`, solo se responde) |
| `POST /api/presupuesto/ia/programa` | `{ contexto, alcance, actividades }` (hasta 150): paquetes de trabajo y predecesoras propuestos, guardados como borrador |
| `POST /api/presupuesto/ia/chat` | `{ pregunta, contexto, historial }`: responde una pregunta sobre el presupuesto (`{ respuesta, items }`, con los códigos de las partidas que menciona) |
| `GET` / `PUT /api/presupuesto/ia/borradores` | Borradores pendientes de una tarea (`?tarea=edt\|estructura\|insumos\|apu`) / `{ decisiones: [{ id, estado, final? }] }` (`final` es lo que se aplicó; si difiere de la propuesta cuenta como editado) |
| `GET` / `PUT /api/presupuesto/programacion` | Leer (`programacion: null` hasta el primer guardado) / guardar `{ programacion, version }` (solo quien edita; 409 `version-conflict`) |
| `GET` / `PUT /api/presupuesto/avance` | Los cortes, las líneas base y la vigente con sus filas / guardar `{ avance, version }` (409 `version-conflict`) |
| `GET` / `POST` / `PUT /api/presupuesto/avance/lineas-base` | Una línea base (`?id=`) / guardar `{ nombre, datos }` como vigente / `{ id }` medir contra otra |
| `GET` / `PUT /api/presupuesto/elementos/ejecucion` | Por partida, elementos ejecutados hasta `?hasta=` / marcar `{ marcas: [{ itemId, ifcGuid }], fecha }` (`null`: pendiente; no en el futuro) |
| `GET /api/presupuesto/elementos/avance` | Todos los elementos asociados con su día de ejecución (para colorear el modelo) |
| `GET /api/presupuesto/elementos/resumen` | Mediciones y conteos por partida |
| `POST /api/presupuesto/elementos/consulta` | `{ itemIds }` o `{ ifcGuids }` |
| `PUT /api/presupuesto/elementos` | `{ itemId, upsert: [{ ifcGuid, modelId, cantidad }], remove: [ifcGuid] }` |
| `PUT /api/presupuesto/mediciones` | `{ itemId, campo, campoLabel, unidad }` |

### Configuración

Usa las mismas `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`. Basta con
ejecutar una vez [`supabase/presupuesto.sql`](supabase/presupuesto.sql) en el
**SQL Editor** de Supabase: mientras no se haga, la API responde con un
mensaje que indica ese paso.

Asistente IA (variables de Vercel, nunca en el repositorio):

| Variable | Uso |
|---|---|
| `ANTHROPIC_API_KEY` | Clave del API de Anthropic (proveedor Claude) |
| `GEMINI_API_KEY` | Clave de Google AI Studio (proveedor Gemini). Sin ninguna de las dos, el asistente dice que no está configurado |
| `PRESUPUESTO_IA_PROVEEDOR` | Opcional. `anthropic` o `google` cuando hay las dos claves |
| `PRESUPUESTO_IA_PROYECTO_GESTOR` | Id del proyecto de Trimble Connect cuyos administradores fijan los cupos (por ejemplo, MANAGER PROJECT) |
| `PRESUPUESTO_IA_MODELO` | Opcional. Modelo a usar (por defecto `claude-opus-5-5` o `gemini-3.8-flash`) |
| `PRESUPUESTO_IA_MODELO_RESPALDO` | Opcional (Google). Modelo que responde si el principal falla o se queda sin cuota (por defecto `gemini-3.5-flash-lite`; `no` lo apaga) |
| `PRESUPUESTO_IA_TRM` | Opcional. TRM inicial (por defecto 4.000) mientras no se guarde una en el asistente |

---

## Manuales (proyecto)

Los manuales de la empresa viven en **una carpeta de un solo proyecto** de
Trimble Connect, el "MANAGER PROJECT", que funciona solo como repositorio. En
cada proyecto donde se instala, **Manuales** (`/manuales`) muestra esa
carpeta: se recorren sus subcarpetas, se busca por nombre y los documentos se
leen dentro de la app.

**Los lectores no entran a MANAGER PROJECT.** La app lee la carpeta con una
**cuenta técnica**: un usuario de Trimble Connect, idealmente dedicado (por
ejemplo `manuales@empresa.com`), miembro solo de MANAGER PROJECT y con permiso
de lectura sobre la carpeta. Quién puede leer lo decide la app, con una
**lista de personas autorizadas por correo**. Quien abre Manuales sin estar
autorizado ve **"No tiene acceso"**. Los administradores de MANAGER PROJECT
siempre pueden leer, y son los únicos que ven la pestaña **"Administrar
acceso"**, donde:

- conectan la cuenta técnica: un inicio de sesión de Trimble en una pestaña
  nueva; la sesión se guarda **cifrada** y se renueva sola;
- autorizan o quitan personas, pegando varios correos a la vez, incluso con
  la forma `Nombre <correo>`;
- dan a cada persona una **licencia**: de 1 a 12 meses desde una fecha, hasta
  una fecha elegida, o sin vencimiento.

**Licencias.** La fecha de vencimiento es el último día con acceso, contado
en hora de Colombia (`MANUALES_ZONA` cambia la zona).

| Estado | Cuándo |
|---|---|
| Activa | La licencia está vigente |
| Por vencer | Le quedan 15 días o menos |
| Vencida | Pasó su último día |
| Suspendida | El administrador la suspendió, aunque siga vigente |
| Sin vencimiento | No tiene fecha de fin |

En cada persona, el botón **Licencia** la cambia o renueva: si sigue
vigente, la renovación empieza al terminar la actual, y si venció, empieza
hoy. **Suspender** y **Reactivar** cortan y devuelven el acceso sin perder la
licencia. Quien tiene la licencia vencida o suspendida ve "No tiene acceso"
con el motivo y la fecha. La lista muestra cuántas personas hay en cada
estado y se puede filtrar por estado.

**Venta en línea con Mercado Pago y Wompi.** En la pestaña **"Ventas"**,
el administrador abre la venta y define los planes: meses (1 a 12) y precio
en pesos. Quien no tiene acceso, o tiene la licencia vencida, ve los planes
en "No tiene acceso". Quien tiene la licencia vigente ve **Renovar** en la
cabecera, resaltado cuando está por vencer. La persona elige un plan y
**con qué pagar**: Mercado Pago (Checkout Pro: tarjetas, PSE, Efecty) o
Wompi (Web Checkout: Nequi, PSE, Bancolombia, tarjetas), según las que
estén configuradas. Paga en una pestaña nueva y, **al aprobarse el pago,
su licencia se crea o se extiende sola**, sin que el administrador haga
nada:

- La licencia va al correo de Trimble Connect de quien compra, y el precio
  sale del plan, nunca de la solicitud.
- Si la licencia sigue vigente, los meses se suman desde su vencimiento; si
  venció (o es nueva), desde hoy.
- Cada compra se aplica **una sola vez** (`manuales_aplicar_pago`, todo en
  una transacción), aunque el pago se notifique varias veces.
- El pago siempre se lee de la pasarela de esa compra antes de aplicarlo,
  así que un aviso falso no abre los manuales; y un pago solo se aplica a
  una compra hecha con esa misma pasarela. En Wompi, cada checkout va
  firmado con el secreto de integridad, así que el monto y la referencia no
  se pueden cambiar. El pago se confirma por cuatro caminos:
  1. el aviso de la pasarela (`notification_url` de cada compra en Mercado
     Pago; la URL de eventos del panel de Wompi);
  2. la página a la que vuelve quien paga;
  3. la pantalla de Manuales, que espera el pago y consulta cada 5 segundos;
  4. la tarea diaria, que revisa las compras pendientes de los últimos 3
     días.
- Un pago por menos del valor queda en **Revisar**, sin licencia.
- Un reembolso o contracargo marca la compra **Reembolsada**. La licencia
  no se quita sola: el administrador decide si la suspende.
- Las cuentas suspendidas o sin vencimiento no pueden comprar.

Los estados de Wompi se traducen a los de Mercado Pago (APPROVED →
aprobado, PENDING → pendiente, DECLINED/ERROR → rechazado, VOIDED →
reembolsado), así que las dos pasarelas comparten las mismas reglas.

La pestaña "Ventas" muestra cómo está configurada cada pasarela y lista las
compras con su estado (pendiente, aprobada, revisar, reembolsada), la
pasarela, el pago y el nuevo vencimiento. Las compras pendientes tienen el
botón **Verificar pago**, que consulta la pasarela al momento.

**Estados de cuenta.** La pestaña **"Estados de cuenta"** (administradores) arma,
para un mes o un año, el estado de las ventas para revisiones fiscales y
control financiero ([`lib/manuales/contabilidad.ts`](lib/manuales/contabilidad.ts)):

- **Recaudo** (caja): ventas aprobadas y reembolsos en el día en que
  ocurrieron (hora de Colombia), recaudo neto y ticket promedio.
- **Ingresos**: cada licencia se reconoce día a día durante su término
  (desde el pago, o desde el vencimiento anterior si se renovó antes de
  vencer). Se muestra el ingreso devengado del período y el diferido al
  cierre, con su conciliación: diferido inicial + ventas no reembolsadas −
  devengado = diferido final. Las compras reembolsadas no generan ingreso.
- Desglose por pasarela, por plan y mes a mes; libro de movimientos con el
  id del pago para conciliar con los extractos de Mercado Pago y Wompi; y
  los pagos por revisar.
- **Exportar a Excel**: hojas Resumen, Por mes, Movimientos y Por revisar.

**Pagos manuales.** Al autorizar o renovar a alguien a mano ("Autorizar" y
el botón "Licencia"), el administrador registra cómo pagó: **pago recibido**
(valor, medio: transferencia, consignación, efectivo, Nequi o Daviplata
directo, datáfono u otro; fecha, referencia y soporte), **cortesía** (queda
en $ 0) o **registrar después**. Esos pagos quedan en `manuales_pagos` con
pasarela `manual` y entran a los estados de cuenta como los de las
pasarelas. En "Ventas" se pueden **anular** con un motivo: quedan como un
reverso, nunca se borran. La alerta **"Licencias sin pago registrado"** de
"Estados de cuenta" lista a quienes tienen acceso sin una compra, un pago
manual o una cortesía que termine cuando termina su licencia, y permite
registrar el pago ahí mismo.

Los valores son brutos: las comisiones, retenciones e impuestos que
descuentan las pasarelas están en sus extractos. No reemplaza la
contabilidad formal ni la facturación electrónica.

Los documentos se suben y actualizan en MANAGER PROJECT como siempre, y Manuales
muestra siempre la versión actual.

**Cómo funciona la cuenta técnica.** Trimble Connect no acepta tokens de
aplicación (*client credentials*): una persona inicia sesión una vez con la
cuenta y el servidor guarda su *refresh token*.

- El inicio de sesión usa el flujo *authorization code* con PKCE de Trimble
  Identity y la app OAuth "apibasedatos".
- Los *refresh tokens* son de un solo uso: cada renovación guarda el nuevo, y
  solo un servidor renueva a la vez (`manuales_tomar_turno`).
- Se cifran con AES-256-GCM, con una clave derivada de
  `TRIMBLE_CLIENT_SECRET`: sin ese secreto, una fila robada no sirve.
- Trimble pide renovar al menos cada 9 días. La tarea diaria de Vercel
  ([`vercel.json`](vercel.json) → `/api/manuales/mantener`) la renueva si
  la última renovación tiene más de 20 horas.

Si la sesión se pierde (por ejemplo, porque cambió el secreto), Manuales
pide al administrador volver a conectar la cuenta.

| Archivo | Cómo se ve |
|---|---|
| PDF | Dentro de la app, dibujado con **pdf.js**. El visor PDF de Chrome no funciona en el marco restringido donde Trimble Connect carga las extensiones ("Chrome ha bloqueado esta página") |
| Word, Excel, PowerPoint, DWG/DXF | La versión PDF que genera Trimble Connect, cuando la tiene |
| Imágenes, video, audio | Dentro de la app |
| TXT, CSV, MD | Como texto |
| Otros (ZIP...) | "Descargar" |

"Abrir en Trimble Connect" aparece solo para los administradores, que son
miembros de MANAGER PROJECT. Los PDF de más de 100 MB no se cargan dentro de
la app.

**Configuración (una vez):**

1. Supabase → SQL Editor: ejecuta [`supabase/manuales.sql`](supabase/manuales.sql).
2. Vercel → Environment Variables:
   - `TRIMBLE_CLIENT_SECRET`, con el Client Secret de "apibasedatos";
   - opcional: `CRON_SECRET`, para que solo Vercel llame a la tarea diaria;
   - para vender licencias: `MERCADOPAGO_ACCESS_TOKEN`, el Access Token de
     tu aplicación de Mercado Pago (Tus integraciones → Credenciales de
     producción). Las de prueba también empiezan por `APP_USR-`: la pestaña
     "Ventas" muestra la cuenta de Mercado Pago conectada y si es de prueba
     (`/users/me`, etiqueta `test_user`), y entonces se paga con una cuenta
     compradora de prueba y las tarjetas de prueba;
   - opcional: `MERCADOPAGO_WEBHOOK_SECRET`, la clave secreta de los
     Webhooks de Mercado Pago, configurados con la URL
     `https://trimble-docs.vercel.app/api/manuales/pagos/webhook` y el evento
     "Pagos": se verifica la firma de los avisos. Sin ella, igual funciona,
     porque cada pago se lee de Mercado Pago antes de aplicarlo;
   - para cobrar con Wompi: `WOMPI_PUBLIC_KEY` (llave pública) y
     `WOMPI_INTEGRITY_SECRET` (secreto de integridad), del panel de
     comercios de Wompi. Las llaves `pub_test_`/`test_` usan el Sandbox y
     las `pub_prod_`/`prod_`, producción; todas deben ser del mismo
     ambiente (la pestaña "Ventas" avisa si no);
   - recomendadas para Wompi: `WOMPI_PRIVATE_KEY` (para consultar las
     compras pendientes por su referencia) y `WOMPI_EVENTS_SECRET` (para
     verificar el checksum de los eventos). En el panel de Wompi, configura
     la URL de eventos `https://trimble-docs.vercel.app/api/manuales/pagos/wompi`;
   - opcional: `MANUALES_URL_PUBLICA`, la dirección pública de la app, si no
     es la de las solicitudes.

   Después, vuelve a desplegar.
3. En MANAGER PROJECT, invita a la cuenta técnica con permiso de lectura
   sobre la carpeta.
4. Conéctala en Manuales → "Administrar acceso" → **Conectar cuenta
   técnica**:
   1. Inicia sesión con la cuenta técnica en la pestaña que se abre.
   2. Al terminar, esa pestaña muestra una página de `http://localhost` que
      no carga.
   3. Copia la dirección completa de la barra y pégala en **Completar
      conexión**.

   **Por qué hay que pegar la dirección:** la app "apibasedatos" solo tiene
   registradas como *Callback URLs* `http://localhost` y la de Postman, y
   la consola de Trimble (console.trimble.com) hoy solo admite usuarios
   internos de Trimble, así que no se puede agregar la de esta app.
   Comprobado contra id.trimble.com: la URL de Manuales responde
   `invalid_grant`, `http://localhost` sí se acepta.

   Si algún día se registra
   `https://trimble-docs.vercel.app/api/manuales/oauth/callback`, define
   `MANUALES_REDIRECT_URI` con esa URL y la conexión se completa sola.

La carpeta está fijada en
[`lib/manuales/config.ts`](lib/manuales/config.ts) (`CARPETA_PREDETERMINADA`):
`https://web.connect.trimble.com/projects/KU8qY2Zf234/data/folder/T3InEwS6b9g`.
La variable `MANUALES_CARPETA` en Vercel la reemplaza por el enlace de otra
carpeta o proyecto.

**API.** Todas las rutas llevan el token del usuario en
`Authorization: Bearer` y `?projectId=` del proyecto donde se abrió.

| Ruta | Uso |
|---|---|
| `GET /api/manuales/estado` | Quién es el usuario, si está autorizado o es administrador, y (para administradores) la cuenta técnica |
| `GET /api/manuales/carpeta?folderId=` | La carpeta de manuales o una subcarpeta (403 `no-autorizado`; 404 `fuera` si no es de los manuales) |
| `GET /api/manuales/buscar?q=` | Búsqueda por nombre en todas las subcarpetas (hasta 400 carpetas o 200 resultados) |
| `GET /api/manuales/archivo?fileId=&pdf=1` | Enlace nuevo al archivo (o a su versión PDF) |
| `GET /api/manuales/archivo/contenido?fileId=&pdf=1` | El contenido, transmitido desde el almacenamiento de Trimble |
| `POST /api/manuales/admin/conectar` | URL de inicio de sesión para conectar la cuenta técnica (administradores) |
| `POST /api/manuales/admin/completar` | `{ enlace }`: la dirección de `http://localhost/?code=…&state=…` pegada por el administrador; completa la conexión |
| `DELETE /api/manuales/admin/cuenta` | Desconectar la cuenta técnica (revoca su sesión) |
| `GET` / `POST` / `PATCH` / `DELETE /api/manuales/admin/autorizados` | Listar (con el estado de cada licencia), autorizar (`{ texto, licencia, pago? }`), cambiar la licencia, suspender/reactivar o registrar un pago (`{ email, licencia?, suspendido?, pago? }`) o quitar (`?email=`). El pago es `{ tipo: "pago", valor, medio, fecha, referencia?, soporte? }` o `{ tipo: "cortesia", fecha?, soporte? }`. La licencia es `{ meses: 1-12, inicio? }`, `{ vence, inicio? }` o `{ sinVencimiento: true }` |
| `GET` / `PUT /api/manuales/admin/venta` | La venta en línea y cómo están configurados Mercado Pago y Wompi; guardar `{ habilitada, planes: [{ meses, precio }] }` (administradores) |
| `GET` / `POST /api/manuales/admin/pagos` | Las compras, de la más nueva a la más vieja; `{ orden }` consulta la pasarela por una compra pendiente; `{ orden, anular: true, motivo }` anula un pago manual (administradores) |
| `GET /api/manuales/admin/contabilidad` | Todas las compras con pago (aprobadas, por revisar y reembolsadas), `hoy` y la zona horaria, para los estados de cuenta (administradores) |
| `POST /api/manuales/pagos` | `{ meses, pasarela: "mercadopago" \| "wompi" }`: inicia la compra de una licencia para el correo de quien llama y devuelve el checkout de la pasarela (`url`) y la compra (`orden`) |
| `GET /api/manuales/pagos/orden?id=` | Cómo va la compra de quien llama; mientras está pendiente, también consulta su pasarela |
| `POST /api/manuales/pagos/webhook` | Avisos de pago de Mercado Pago (Webhooks e IPN). Sin token: el pago se lee de Mercado Pago, y con `MERCADOPAGO_WEBHOOK_SECRET` se exige la firma de los avisos firmados |
| `GET /api/manuales/pagos/retorno` | Página a la que vuelve quien paga en Mercado Pago (`back_urls`); aplica el pago al momento. Sin token |
| `POST /api/manuales/pagos/wompi` | Eventos de Wompi (`transaction.updated`). Sin token: la transacción se lee de Wompi, y con `WOMPI_EVENTS_SECRET` se exige un checksum válido |
| `GET /api/manuales/pagos/retorno/wompi` | Página a la que vuelve quien paga en Wompi (`redirect-url`, `?id=`); aplica el pago al momento. Sin token |
| `GET /api/manuales/oauth/callback` | Vuelta automática del inicio de sesión, si esa URL está registrada (`MANUALES_REDIRECT_URI`). Sin token: la valida el `state` de un solo uso |
| `GET /api/manuales/mantener` | Tarea diaria que mantiene viva la sesión y revisa las compras pendientes |

Códigos de error:

- `no-autorizado` (403);
- `sin-cuenta`, `cuenta-vencida`, `cuenta-sin-acceso`, `sin-oauth` (503:
  el administrador debe revisar la cuenta técnica);
- `trimble-session` (401: recargar Trimble Connect);
- compras (409): `venta-cerrada`, `sin-pasarela`, `pasarela`,
  `suspendida`, `sin-vencimiento`, `plan`; `demasiadas` (429: más de 10
  compras en una hora).

---

## Compras y Contratación (proyecto)

Abastecimiento de la obra a partir de los insumos planificados en
Presupuesto: requisiciones, cotizaciones y proveedores, órdenes de compra y
contratos, documentos en el CDE del proyecto y recepción en obra. Se
construye por fases; ya están **el acceso por rol, la auditoría, la consulta
de los insumos del presupuesto, las requisiciones, los proveedores, las
cotizaciones con su comparativo, las órdenes de compra y contratos, sus documentos en el CDE, la recepción en obra y el panel con la trazabilidad de cada insumo**. Aparece en el menú lateral del
proyecto (`/compras`, `manifest-compras.json`); no tiene panel del visor 3D.

Presupuesto sigue siendo la única fuente de insumos, cantidades y precios:
Compras solo los lee y nunca escribe en las tablas `presupuesto_*`.

### Quién entra

- La identidad es la del usuario de Trimble Connect, comprobada en el
  servidor con su token (igual que en Presupuesto; no hay Supabase Auth).
  Ser miembro del proyecto **no basta**: hace falta un acceso a Compras
  vigente en ese proyecto. Sin él, la página solo dice a quién pedírselo.
- **Activar Compras.** En un proyecto sin administrador de Compras, un
  administrador del proyecto en Trimble Connect ve el botón "Activar Compras
  en este proyecto". Queda como **Administrador de plataforma** (todos los
  permisos, desde hoy y sin fecha final) y se crean los 9 roles iniciales.
  Desde ese momento el botón desaparece y los demás administradores de
  Trimble también necesitan que se les dé acceso. No hay claves ni listas de
  personas en el código.
- Cada acceso es **un rol por persona**, con fecha de inicio y, si se
  quiere, fecha final (ambas incluidas, en hora de Colombia). Revocar no
  borra el registro: queda "Revocada" y se puede reactivar.
- La autorización se lee de la base en **cada solicitud**, sin caché: un
  acceso revocado deja de servir en la siguiente acción, aunque la página
  siga abierta. (La pertenencia al proyecto en Trimble se recuerda 2
  minutos, como en las demás extensiones.)

### Roles y matriz de permisos

Un permiso es un módulo con una acción. Los módulos son todos los de la
herramienta, aunque algunos lleguen en fases siguientes: Accesos y roles,
Auditoría, Insumos del presupuesto, Requisiciones, Proveedores, Cotizaciones
y comparativos, Órdenes de compra, Contratos, Documentos (CDE), Recepción en
obra y Panel y trazabilidad. Las acciones: ver, crear, editar,
aprobar/rechazar, aprobar sobre el presupuesto (solo en Requisiciones),
anular, cargar/descargar documentos y administrar (dar accesos; en
Documentos, preparar las carpetas y los tipos de documento). Solo se ofrecen
las combinaciones que tienen sentido: 43 permisos.

| Rol inicial | Para qué |
|---|---|
| Administrador de plataforma | Todo, incluido dar y revocar accesos. Su matriz no se puede cambiar |
| Director | Ve todo y aprueba requisiciones (también sobre el presupuesto), comparativos, órdenes, contratos y recepciones |
| Residente | Pide insumos (requisiciones) y registra lo que llega a la obra |
| Compras | Proveedores, cotizaciones, comparativos y órdenes de compra |
| Presupuesto y costos | Revisa que lo pedido quepa en el presupuesto y aprueba requisiciones |
| Jurídica | Documentación legal de proveedores y contratos |
| Almacén | Recepción en obra: recibido, aceptado, rechazado o devuelto, con su acta |
| Finanzas | Aprueba órdenes y contratos desde lo financiero |
| Auditor | Consulta todo, incluida la auditoría, sin cambiar nada |

Al principio solo el Administrador de plataforma administra accesos. En
**Accesos y roles → Roles y permisos** se ajusta la matriz de cada rol con
casillas (la celda cambiada se ilumina en amarillo hasta guardar) y se crean
roles nuevos. Los roles no se borran: los creados se desactivan (quien lo
tenga deja de entrar) y los iniciales no se desactivan.

### Reglas que nadie se salta

Se revisan en el servidor y otra vez en PostgreSQL (funciones
`compras_guardar_usuario` y `compras_guardar_rol`), con un candado por
proyecto para que dos cambios al mismo tiempo no se crucen:

- **Se niega por defecto**: sin acceso vigente o sin el permiso, la
  respuesta es 403 y el intento queda en la auditoría.
- Nadie cambia su propio acceso ni el rol que tiene asignado.
- Nadie da un rol, edita un rol ni cambia el acceso de otra persona si eso
  supone permisos que no tiene: así nadie se sube de nivel ni baja a quien
  está por encima.
- La matriz del Administrador de plataforma no cambia: siempre tiene todo.
- Siempre queda al menos un Administrador de plataforma vigente y sin fecha
  final.
- Solo se da acceso a personas del equipo del proyecto en Trimble Connect
  (revocar sí funciona con quien ya salió del proyecto).
- Guardar sobre un cambio de otra persona responde 409 `version-conflict` y
  la pantalla vuelve a cargar los accesos.

### Auditoría

Pestaña **Auditoría** (permiso Auditoría: ver). Cada fila dice quién, a
quién, qué, en qué proyecto, cuándo (DD-MM-AAAA y hora de Colombia) y el
resultado (hecho, negado o error), con el detalle: rol y fechas antes →
después, permisos agregados o quitados, o el motivo de la negación. Se
registran todos los cambios y todos los intentos negados, incluido entrar
sin acceso. Es **solo inserción**: un trigger rechaza cualquier cambio,
borrado o vaciado de la tabla, y al rol de servicio se le quitaron esos
permisos. Se filtra por fechas, resultado y módulo, de 200 en 200.

### Insumos del presupuesto

Pestaña **Insumos del presupuesto** (permiso Insumos: ver). Lista los insumos
planificados del proyecto con su código, unidad, tipo, precio, cantidad y
monto planificados, y con un clic las partidas que usan cada uno (ítem,
metrado, si el metrado viene del modelo "3D" y cuánto del insumo pide cada
una). Se filtra por texto, tipo y forma de compra, y dice qué versión del
presupuesto se leyó y quién la guardó.

- Las cantidades son **las mismas de la "Lista de insumos" de Presupuesto**
  (todos los subpresupuestos, entrando en las subpartidas): Compras usa las
  mismas funciones de cálculo (`listaInsumos`, `consumoDeApu`) y una prueba
  compara el resultado. El metrado del modelo cuenta igual que en Presupuesto:
  la suma de los elementos (o cuántos son, si se cuentan), salvo en las
  partidas puestas en "manual".
- Un insumo se identifica por su clave en el presupuesto (el id del insumo
  del catálogo); las requisiciones guardarán además una copia de sus datos.
- Forma de compra: materiales y equipos por **orden de compra**;
  subcontratos y mano de obra por **contrato**. Los insumos en porcentaje
  (herramienta menor, "%MO") no se compran: se listan aparte con su valor.
- Es solo lectura: `lib/compras/presupuestoLectura.ts` solo hace consultas
  GET a `presupuesto_documentos`, `presupuesto_mediciones` y la vista
  `presupuesto_resumen_elementos` (una prueba lo verifica).
- Columnas **Solicitado** (requisiciones enviadas con lo pedido, y aprobadas
  con lo aprobado), **Aprobado**, **Comprometido** (órdenes y contratos
  emitidos) y **Por solicitar** (planificado menos solicitado; en rojo si se
  pasó) y **Recibido** (aceptado en obra, en recepciones aprobadas).

### Requisiciones

Pestaña **Requisiciones** (permiso Requisiciones: ver). Lista con número
(REQ-0001, consecutivo por proyecto), fecha de creación, solicitante, fecha
requerida en obra (en rojo si ya pasó y sigue pendiente), prioridad, estado,
cuántos insumos y el valor estimado a precios del presupuesto. Se filtra por
estado y "solo las mías"; un atajo muestra las que están por aprobar.

**Cómo se usa:** ＋ Nueva requisición → fecha requerida (DD-MM-AAAA),
prioridad (baja, normal, alta, urgente) y para qué se necesita → en
"Agregar un insumo" se escribe el código o la descripción y se elige de la
lista (dice cuánto queda disponible) → cada línea propone lo disponible
como cantidad, se puede asignar a una partida o dejar "Todo el proyecto" →
**Guardar borrador** o **Enviar a aprobación**. Quien aprueba abre la
requisición, ajusta la columna "Aprobar" si aprueba menos, y elige
**Aprobar** (nota opcional), **Devolver** (vuelve a borrador para corregir)
o **Rechazar**; también se puede **Anular**. Devolver, rechazar y anular
piden el motivo, que queda a la vista en la requisición.

Estados: borrador → por aprobar → aprobada o rechazada; devuelta vuelve a
borrador; borrador, por aprobar o aprobada se pueden anular. Nunca se borran.

Reglas (en `lib/compras/requisiciones.ts` con pruebas, y otra vez en
PostgreSQL dentro de una transacción con candado por proyecto):

- Solo insumos que están en el presupuesto vigente (no los de porcentaje), y
  la partida, si se elige, debe usar ese insumo. Código, descripción,
  unidad, tipo y precio se copian del presupuesto en el servidor (no los
  manda el navegador); el mismo insumo y partida no se repite.
- **Límite por insumo para todo el proyecto**: lo ya pedido en otras
  requisiciones enviadas o aprobadas más lo de esta no puede pasar lo
  planificado más la **tolerancia** (0 % de entrada; la cambia quien
  administra accesos, con "Cambiar" junto a la lista, donde también va el
  mínimo de cotizaciones). Para pasarlo hay que
  escribir la **justificación del exceso** en la línea; el mensaje dice
  cuánto se pediría, cuánto ya se pidió y el límite.
- Aprobar por encima del límite requiere el permiso **Aprobar sobre el
  presupuesto** (el Director lo trae en los proyectos que se activen desde
  ahora; en un proyecto ya activado, el administrador lo marca en la matriz).
- **Quien pide no decide** sobre su propia requisición (aprobar, devolver o
  rechazar), aunque tenga el permiso.
- El borrador lo cambia quien lo pidió (si puede crear) o quien puede editar
  requisiciones. Para enviar hace falta al menos un insumo, la justificación
  y una fecha requerida que no haya pasado.
- Se aprueba entre 0 y lo pedido por línea, y al menos una línea; al enviar
  se guarda lo planificado de cada insumo y la versión del presupuesto.
- Dos personas enviando o aprobando a la vez no pasan juntas el límite: la
  base las atiende una por una (prueba incluida).
- Todo queda en la auditoría: crear, editar, enviar, aprobar (con lo
  aprobado), devolver, rechazar y anular (con el motivo), los intentos sin
  permiso y los cambios de tolerancia.

### Proveedores

Pestaña **Proveedores** (permiso Proveedores: ver). Cada proyecto tiene los
suyos: NIT o cédula con su **dígito de verificación** (se calcula con el
método de la DIAN; si se escribe uno equivocado, la pantalla dice cuál es),
persona natural o jurídica, razón social, nombre comercial, contacto,
teléfono, correo, ciudad, dirección, qué suministra (materiales, equipos,
subcontratos, mano de obra), si es responsable de IVA y observaciones. El NIT
no se repite en el proyecto. Al abrir uno se ven sus cotizaciones.

Un proveedor no se borra: con **Inactivar o bloquear** (permiso Proveedores:
anular) pasa a inactivo o bloqueado con el motivo (por ejemplo "RUT
vencido"), y así no recibe cotizaciones nuevas ni puede ser elegido. Se
reactiva igual.

### Cotizaciones y comparativo

Pestaña **Cotizaciones** (permiso Cotizaciones: ver). Lista las requisiciones
aprobadas con cuántas cotizaciones vigentes tienen (en naranja si son menos
del mínimo), el estado de su comparativo y el proveedor elegido.

**Cómo se usa:** abrir la requisición → **＋ Registrar cotización** → elegir
el proveedor (activo y sin cotización en esa requisición), número del
proveedor, fecha, vigencia, plazo de entrega en días, días de pago (0 =
contado), anticipo y condiciones → por cada insumo aprobado: si lo cotiza,
cantidad (hasta lo aprobado), precio unitario sin IVA, descuento e IVA (19 %
de entrada; 0 % si el proveedor no es responsable de IVA). Las cotizaciones
se ven lado a lado: precio unitario neto de cada insumo con su diferencia
contra el precio del presupuesto (verde si es menor, rojo si es mayor),
subtotal, IVA, total, entrega, pago, vigencia, si cubre todo lo aprobado y
el puntaje. Se elige una y **Proponer este proveedor**; otra persona con el
permiso de aprobar la **aprueba** (nota opcional) o la **devuelve** con el
motivo para corregir.

Reglas (`lib/compras/cotizaciones.ts` con pruebas, y en PostgreSQL):

- **Puntaje** con pesos que suman 100 (70 precio, 20 entrega, 10 pago de
  entrada; se cambian en el comparativo): precio = el total más bajo entre
  las que cubren todo ÷ el total de cada una; entrega = (plazo más corto +
  1) ÷ (plazo + 1); pago = (días de crédito + 1) ÷ (los más largos + 1). La
  **mejor** es la de mayor puntaje entre las que cubren todo lo aprobado.
- No se pueden elegir las **vencidas** ni las de proveedores no activos.
- La **justificación** es obligatoria si la elegida no es la mejor, si no
  cubre todo lo aprobado o si hay menos cotizaciones vigentes que el
  **mínimo** (3 de entrada; lo cambia quien administra accesos).
- **Quien propone no aprueba**; el rol Compras propone y el Director
  aprueba (Cotizaciones: aprobar).
- Mientras el comparativo está propuesto o aprobado, sus cotizaciones no se
  corrigen ni se anulan; si lo devuelven, sí. Anular una cotización pide
  motivo y no la borra.
- Una cotización por proveedor y requisición, solo sobre requisiciones
  aprobadas y sus líneas aprobadas, sin pasar la cantidad aprobada.
- Todo queda en la auditoría: proveedores creados, corregidos, bloqueados;
  cotizaciones registradas, corregidas y anuladas; comparativos guardados,
  propuestos (con la elegida y la justificación), aprobados y devueltos.

### Órdenes de compra y contratos

Pestaña **Órdenes y contratos** (permiso Órdenes: ver o Contratos: ver; cada
quien ve los tipos que su rol le deja). Arriba, **Por ordenar**: las
requisiciones con proveedor elegido y aprobado que aún tienen cantidades
pendientes, con su valor; desde ahí **Crear orden de compra** (permiso
Órdenes: crear, rol Compras) o **Crear contrato** (Contratos: crear, rol
Jurídica). Abajo, la lista con número (OC-0001 y CT-0001, cada tipo con su
consecutivo), proveedor, requisición, fecha de entrega o terminación, estado
(con "rev. N" si se modificó), total y quién la elaboró.

**Cómo se usa:** fecha de entrega (o de terminación del contrato), lugar,
forma de pago, días de pago y anticipo (vienen de la cotización); en
contratos además objeto, pólizas exigidas y retención de garantía (5 % de
entrada). Cada insumo de la cotización elegida se incluye o no, con la
cantidad que se ordena (propone lo pendiente). Los precios, descuentos e IVA
son los de la cotización. **Guardar borrador** o **Enviar a aprobación**;
otra persona con el permiso de aprobar (Director o Finanzas) la **aprueba y
emite** o la **devuelve**. Una emitida se puede **Modificar** (en contratos,
otrosí) con el motivo: la versión vigente queda guardada sin cambios
posibles, la orden vuelve a borrador como revisión siguiente, ahí sí se
pueden ajustar precios y cantidades, y vuelve a aprobación. **Anular** pide
motivo, no borra y libera lo comprometido.

Reglas (`lib/compras/ordenes.ts` con pruebas, y en PostgreSQL):

- **No se compromete dos veces la misma cantidad**: lo ordenado de cada
  línea de la requisición, sumando todas las órdenes y contratos no anulados
  (también los borradores), no pasa lo aprobado ni lo cotizado por el
  proveedor elegido. La función que guarda lo revisa con candado por
  proyecto, y un trigger diferido lo vuelve a revisar al cerrar cada
  transacción aunque alguien escriba directo en la tabla (probado).
- Solo desde requisiciones aprobadas con comparativo aprobado, y solo con
  los insumos que cotizó el proveedor elegido.
- En la revisión 0 los precios deben ser los de la cotización (la base lo
  exige); solo una modificación los cambia.
- Quien elabora (o modifica) no aprueba; devolver, anular y modificar piden
  motivo; el contrato no se envía sin objeto; la fecha no puede haber pasado.
- Una requisición con órdenes o contratos vigentes no se anula (primero se
  anulan ellos).
- Todo queda en la auditoría: crear, editar, enviar, aprobar, devolver,
  anular y modificar, con la revisión y el motivo.

### Recepción en obra

Pestaña **Recepción en obra** (permiso Recepción en obra: ver). Arriba están
las órdenes y contratos emitidos con su avance de recibo (**Sin recibir**,
**Parcial** con su porcentaje o **Completa**) y, con **Ordenado vs.
recibido**, la tabla de diferencias por insumo: ordenado, aceptado (en
recepciones aprobadas), en trámite (en borrador o por aprobar), rechazado,
devuelto y pendiente. Quien la ve no ve precios: solo cantidades.

**Registrar recepción** (Recepción en obra: crear; por ejemplo el
residente) abre la recepción REC-0001 de esa orden: fecha de recibo (no
posterior a hoy), remisión del proveedor, observaciones y, por insumo, lo
**recibido**, lo **rechazado** con su motivo y lo **devuelto** al
proveedor. Lo **aceptado** es recibido menos rechazado. Se admiten entregas
parciales: cada entrega es una recepción.

Reglas (en el servicio y otra vez en PostgreSQL, bajo el mismo bloqueo que
las órdenes):

- Aceptado + rechazado = recibido; lo devuelto no pasa lo rechazado; un
  rechazo necesita su motivo.
- Lo aceptado de una línea, sumando todas las recepciones no anuladas
  (borradores incluidos), no pasa lo ordenado. Si llegó de más, el
  excedente se rechaza. Un trigger diferido lo vuelve a revisar aunque
  alguien escriba directo en la tabla.
- Solo se recibe contra órdenes y contratos **emitidos** (no en borrador,
  por aprobar, en modificación ni anulados).
- Borrador → **Enviar a aprobación** → **Aprobar** (Recepción en obra:
  aprobar; por ejemplo almacén o el director). Quien la registró no la
  aprueba ni la devuelve. Devolver y anular piden motivo. Una recepción
  aprobada se puede anular (Recepción en obra: anular) y deja de contar.
- Al aprobarse, lo aceptado aparece como **Recibido** en Insumos del
  presupuesto y en el avance de la orden.

**La orden respeta lo recibido:** una orden o contrato con recepciones
vigentes no se anula (`con-recepciones`), y una modificación no puede dejar
una línea, ni quitarla, por debajo de lo ya aceptado (`bajo-lo-recibido`).
Ambas cosas las revisan también triggers en la base.

**Acta y soportes:** cada recepción tiene su sección de documentos (en
"Actas y recepciones" del CDE): la remisión del proveedor, fotos o soportes
y, cuando está aprobada, **Guardar el acta en el CDE**, que genera el acta
en PDF (orden, proveedor, fecha, remisión, ordenado, recibido, aceptado,
rechazado, devuelto, motivos del rechazo y firmas de quien recibió y quien
aprobó). El acta es reproducible, como el PDF de la orden.

### Documentos en el CDE

Los archivos de Compras viven en las carpetas del proyecto en Trimble
Connect, nunca en la base de datos ni en Supabase Storage. Compras guarda
solo la referencia: id del archivo y de su versión en Trimble, carpeta,
nombre, tamaño, huella SHA-256, quién lo cargó y el estado de sincronización.

**Carpetas.** En la pestaña **Documentos (CDE)**, quien tiene Documentos:
administrar pulsa **Revisar en Trimble** (no crea nada: muestra qué existe)
y luego **Preparar carpetas**, que pide confirmación con la lista exacta de lo
que va a crear. En la raíz del proyecto queda:

```
Compras y Contrataciones/
  Requisiciones/
  Cotizaciones/
  Órdenes de compra/
  Contratos/
  Documentación legal de proveedores/
    890.903.938-8 Ferretería A/   (una por proveedor, al cargar su primer documento)
  Actas y recepciones/
```

Si ya hay carpetas con esos nombres, se usan (no se duplican); si alguien
movió o borró una, se vuelve a buscar o crear. Repetirlo no cambia nada.
Queda en la auditoría.

**Cargar.** Cada requisición, cotización, orden, contrato y proveedor tiene
su sección **Documentos** (permiso "Documentos" del módulo: por ejemplo,
Requisiciones: documentos). Se elige el tipo, el archivo (hasta 100 MB) y,
para los legales del proveedor, el vencimiento (sugerido según el tipo).
Antes de cargar dice en qué carpeta quedará. El archivo toma un nombre fijo:
`REQ-0001 - Soporte - cotización ferretería [d0000000].pdf` (registro, tipo,
nombre original y el inicio de su id), así un reintento nunca crea otro.

Cómo viaja: el servidor registra el documento como **Pendiente de respaldo**
y abre la subida en Trimble; el **navegador** envía el archivo directo a la
URL firmada de Trimble (no pasa por Vercel). Si el navegador no puede
(CORS), lo envía el servidor, solo hasta 4 MB (el límite de Vercel), y
comprueba que su huella es la registrada. Luego se pregunta a Trimble hasta
que confirma la carga: solo entonces queda **Respaldado en el CDE**, con su
revisión. Una restricción de la base lo garantiza: un documento no puede
quedar respaldado sin el id y la versión que dio Trimble, ni volver atrás.

**Si algo falla** (se cerró la página, se cayó la red, la subida venció):
queda Pendiente o Error, en la sección del registro y en la cola
**Pendientes de respaldo** de la pestaña Documentos (CDE). **Reintentar**
primero pregunta a Trimble: si el archivo ya llegó, solo se confirma; si la
subida sigue abierta, se reenvía; si venció, se abre otra con el mismo nombre
y con `If-None-Match`, así no hay duplicados. El navegador guarda una copia
local (IndexedDB) hasta la confirmación; si no la tiene, pide el archivo y
revisa que sea el mismo (huella). Cada paso queda en el historial del
documento (**Historial**).

**Abrir** pide a Trimble un enlace de descarga de corta duración con los
permisos del usuario; no hay enlaces públicos. **Anular** pide motivo y deja
el archivo en Trimble (no se borra nada); el nombre queda libre.

**PDF de la orden.** En una orden o contrato emitido, **Guardar el PDF en
el CDE** genera el PDF en el navegador (encabezado, proveedor con NIT,
condiciones, objeto y pólizas del contrato, líneas, IVA y total, quién
elaboró y aprobó) y lo carga en "Órdenes de compra" o "Contratos". El PDF es
reproducible (misma orden, mismo archivo), así un reintento lleva la misma
huella. Una modificación emitida (revisión 1, 2...) se guarda como otro PDF.

**Expediente legal del proveedor.** En la ficha de cada proveedor,
**Expediente legal** muestra cada tipo de documento (RUT, Cámara de
Comercio, cédula del representante, certificación bancaria, seguridad
social, pólizas, otro) con su estado: Falta, Cargado sin confirmar, Vigente,
Por vencer (15 días) o Vencido. Solo cuenta lo que Trimble confirmó. El
expediente queda **Completo**, **Por vencer**, **Vencido** o **Incompleto**;
sale en la lista de proveedores y en la pestaña Documentos (CDE) con lo que
falta. Quien tiene Documentos: administrar ajusta los tipos (nombre,
obligatorio, días de vigencia, activo) o agrega otros; no se quitan, se
desactivan.

La pestaña Documentos (CDE) tiene además **Todos los documentos** (con
búsqueda) y, para administradores, la prueba de escritura.

### Prueba de escritura en el CDE

Al final de la pestaña **Documentos (CDE)** (solo quien tiene Documentos:
administrar). Antes de guardar los documentos de
Compras en las carpetas del proyecto, **Hacer la prueba** confirma que la
extensión puede escribir en Trimble Connect con la sesión del usuario (su
token; no hay cuenta técnica):

1. Lee la carpeta raíz del proyecto (`GET /projects/{id}` → `rootId`,
   `GET /folders/{id}`) y busca la carpeta "Compras - prueba de conexión (se
   puede borrar)" (`GET /folders/{id}/item?name=&type=FOLDER`).
2. Si no existe, la crea (`POST /folders` con el id de versión de la raíz
   como `parentId`, como dice la API; si no lo acepta, con el id).
3. Sube `prueba-compras.txt`: el servidor abre la subida
   (`POST /files/fs/upload` con `If-None-Match: *`) y el **navegador** envía
   el contenido directo a la URL firmada de Trimble (sin pasar por Vercel,
   que limita los envíos a 4.5 MB). Si el navegador no puede (por ejemplo, por
   CORS), lo envía el servidor.
4. Espera a que Trimble confirme la carga (`GET /files/fs/upload`, estado
   DONE con su revisión).
5. Lo sube otra vez con el mismo nombre (con `If-Match` de la versión
   vigente) y comprueba que sale la revisión siguiente.
6. Pide un duplicado con `If-None-Match: *` y comprueba que Trimble lo
   rechaza (así los reintentos no duplicarán archivos).

No borra nada. Muestra cada paso con ✔ o ✖ y en palabras ("Trimble negó el
permiso", "CORS"...), un resumen para copiar y cada paso queda en la
auditoría (acción "Prueba de escritura en el CDE"). El código está en
`lib/compras/cde.ts` (con un Trimble falso en las pruebas que se comporta
como la API documentada) y `components/compras/PruebaCde.tsx`.

### Panel y trazabilidad

Pestaña **Panel** (permiso Panel: ver), la segunda después de Inicio.

**Indicadores** (cada tarjeta dice cómo se calcula; si no hay con qué
calcularlo dice **Sin datos suficientes**, nunca un cero inventado; las que
piden atención se marcan en amarillo):

- Presupuesto de compras comprometido: valor de las órdenes y contratos
  emitidos (sin IVA) sobre el valor planificado de los insumos que se compran.
- Valor comprometido (sin IVA).
- Precio comprado frente al presupuesto: lo comprometido frente a las mismas
  cantidades al precio del presupuesto (positivo: se compró más caro).
- Comprometido ya recibido: lo aceptado en recepciones aprobadas, al precio
  de su orden, sobre el valor comprometido.
- Rechazado en obra: rechazado sobre recibido (alerta por encima de 5 %).
- Tiempo para aprobar una requisición: promedio en días entre envío y
  aprobación.
- Esperando aprobación: requisiciones, órdenes o contratos y recepciones
  enviadas.
- Entregas vencidas: órdenes emitidas con la fecha de entrega pasada sin
  recibir todo.
- Documentos sin respaldo en el CDE y proveedores con expediente por
  completar.

**Insumos: de lo planificado a lo recibido.** Cada insumo con planificado,
solicitado, aprobado, comprometido, recibido, por solicitar, por recibir y
el precio comprado frente al presupuesto, con una barra de avance (recibido
en verde, comprometido por recibir en azul, aprobado sin ordenar en
amarillo). Se puede buscar y dejar solo los que tienen movimiento.

**Ruta del insumo.** Al pulsar un insumo se abre su recorrido:
presupuesto → requisición → cotizaciones (la elegida marcada) → orden o
contrato → recepciones, cada etapa con su estado, cantidades, precios sin
IVA y sus documentos del CDE (con **Abrir** si el rol tiene el permiso de
documentos de ese módulo). La ruta muestra solo lo que el rol puede ver: si
no ve cotizaciones, órdenes o recepciones, esa etapa dice que está oculta;
si no ve requisiciones, la ruta no se muestra.

**Exportar a Excel** descarga un libro con tres hojas: Indicadores, Insumos
y Trazabilidad (una fila por etapa de cada insumo, con sus documentos).
Fechas como fechas (DD-MM-AAAA) y cantidades con 4 decimales.

El plan proponía una vista SQL (`compras_insumo_estado`); el panel se
calcula en el servidor con las mismas funciones que ya usan las demás
pestañas (y sus pruebas), porque lo planificado sale del cálculo del
presupuesto, que vive en el código y no en la base. Por eso esta fase no
cambia `supabase/compras.sql`.

### Esquema de la base de datos

[`supabase/compras.sql`](supabase/compras.sql) (se puede volver a ejecutar
sin perder datos). RLS activado sin políticas en todas las tablas: solo el
servidor (clave de servicio) lee y escribe, y las funciones no las puede
ejecutar nadie más (`revoke` a `public`, `anon` y `authenticated`).

| Tabla / función | Contenido |
|---|---|
| `compras_roles` | Roles de cada proyecto con sus permisos (`text[]`, solo los válidos) y versión |
| `compras_usuarios` | Un acceso por persona y proyecto: rol, desde, hasta, activo, quién lo dio, versión |
| `compras_auditoria` | El registro de solo inserción |
| `compras_permisos_validos()` | La lista de los 43 permisos (la misma de `lib/compras/types.ts`; una prueba lo verifica) |
| `compras_permisos_de(proyecto, persona)` | Los permisos vigentes hoy de una persona |
| `compras_activar(...)` | Activa Compras si el proyecto no tiene administrador vigente |
| `compras_guardar_usuario(...)` / `compras_guardar_rol(...)` | Dan, cambian o revocan con todas las reglas de arriba y su fila de auditoría |
| `compras_config` | Por proyecto: tolerancia sobre lo planificado (%) y mínimo de cotizaciones |
| `compras_consecutivos` | Último número por proyecto y tipo de documento (REQ...) |
| `compras_requisiciones` | Requisiciones: número, estado, solicitante, fecha requerida, prioridad, justificación, motivo, versión del presupuesto, quién envió y decidió |
| `compras_requisicion_lineas` | Líneas: insumo (clave en el presupuesto), partida opcional, copia del insumo, cantidad, cantidad aprobada, planificado al enviar, justificación del exceso. Única por requisición, insumo y partida |
| `compras_solicitado(proyecto, insumo, excluir)` | Lo pedido de un insumo en el proyecto |
| `compras_guardar_requisicion(...)` / `compras_cambiar_estado_requisicion(...)` / `compras_guardar_config(...)` | Guardan con permisos, estados, límites y su fila de auditoría |
| `compras_proveedores` | Proveedores: NIT, dígito de verificación (revisado con `compras_dv`), datos, categorías, IVA, estado y motivo. NIT único por proyecto |
| `compras_cotizaciones` / `compras_cotizacion_lineas` | Cotizaciones (COT-0001) por requisición y proveedor (una registrada por pareja), con fecha, vigencia, entrega, pago, anticipo; líneas con cantidad, precio, descuento e IVA sobre las líneas aprobadas |
| `compras_comparativos` | Por requisición: pesos, cotización elegida, justificación, estado (borrador, propuesto, aprobado), quién propuso y aprobó |
| `compras_guardar_proveedor` / `compras_estado_proveedor` / `compras_guardar_cotizacion` / `compras_anular_cotizacion` / `compras_accion_comparativo` | Guardan con permisos, estados y su fila de auditoría |
| `compras_ordenes` / `compras_orden_lineas` | Órdenes (OC) y contratos (CT): requisición, cotización, proveedor, estado, revisión, quién la elaboró y aprobó, entrega, pago, anticipo, retención, objeto, pólizas; líneas con la cantidad y el precio por línea de requisición |
| `compras_orden_revisiones` | Cómo era cada orden emitida antes de cada modificación (solo inserción) |
| `compras_comprometido(línea, excluir)` + trigger `compras_orden_lineas_sin_doble` | Lo ordenado de una línea; el trigger diferido impide pasar lo aprobado |
| `compras_guardar_orden` / `compras_accion_orden` | Guardan y cambian de estado con permisos, compromiso, precios de la cotización y auditoría |
| `compras_cde_carpetas` | Las carpetas de Compras en Trimble de cada proyecto: clave, nombre, id de la carpeta, ruta, quién y cuándo |
| `compras_documentos` | Referencias a los archivos del CDE: registro al que pertenece, tipo, título, nombre original y en Trimble, carpeta, tamaño, huella, vencimiento, estado (pendiente, respaldado, error, anulado), id de subida, de archivo y de versión, revisión, intentos, último error, motivo de anulación, versión. Nombre único por carpeta; restricciones: respaldado exige archivo, versión y confirmación; anulado exige motivo |
| trigger `compras_documentos_sin_retroceso` | Un documento respaldado no vuelve a pendiente ni cambia de archivo; uno anulado no cambia |
| `compras_sync_historial` | Cada paso de cada carga con Trimble (solo inserción) |
| `compras_recepciones` / `compras_recepcion_lineas` | Recepciones (REC) contra una orden o contrato: estado, fecha, remisión, quién registró y aprobó; líneas por línea de la orden con recibido, aceptado, rechazado, devuelto y motivo (restricciones: aceptado + rechazado = recibido, devuelto ≤ rechazado, rechazo con motivo) |
| `compras_recibido(orden, línea, excluir)` + triggers `compras_recepcion_lineas_sin_exceso` y `compras_recepciones_sin_exceso` | Lo aceptado de una línea de la orden; los triggers diferidos impiden pasar lo ordenado |
| triggers `compras_orden_lineas_sobre_lo_recibido` y `compras_ordenes_con_recepciones` | Una orden no baja de lo aceptado ni se anula con recepciones vigentes |
| `compras_guardar_recepcion` / `compras_accion_recepcion` | Guardan y cambian de estado con permisos, cantidades y auditoría |

### API

Todas bajo `/api/compras`, con `?projectId=` y el token de Trimble
(`Authorization: Bearer`). Cada una revisa el permiso en cada llamada.

| Ruta | Qué hace | Permiso |
|---|---|---|
| `GET estado` | Quién eres, tu acceso y permisos, si se puede activar y a quién pedir acceso | Ninguno (sin acceso deja registro) |
| `POST activar` | Activa Compras en el proyecto | Administrador del proyecto en Trimble, sin administrador de Compras |
| `GET accesos` | Roles y personas | Accesos y roles: ver |
| `PUT accesos/usuarios` | Da, cambia o revoca un acceso | Accesos y roles: administrar |
| `PUT accesos/roles` | Crea o cambia un rol | Accesos y roles: administrar |
| `GET contactos` | Equipo del proyecto en Trimble (solo personas) | Accesos y roles: administrar |
| `GET insumos` | Insumos planificados del presupuesto, con las partidas que los usan y lo solicitado | Insumos: ver |
| `GET requisiciones` | Requisiciones con sus líneas y la tolerancia | Requisiciones: ver |
| `PUT requisiciones` | Crea o cambia un borrador | Requisiciones: crear (o editar) |
| `POST requisiciones/{id}/estado` | Enviar, aprobar, rechazar, devolver o anular | Según la acción |
| `PUT config` | Tolerancia y mínimo de cotizaciones | Accesos y roles: administrar |
| `GET proveedores` / `PUT proveedores` | Proveedores (y sus cotizaciones) / crear o corregir | Proveedores: ver / crear o editar |
| `POST proveedores/{id}/estado` | Activar, inactivar o bloquear | Proveedores: anular |
| `GET cotizaciones` / `PUT cotizaciones` | Requisiciones aprobadas con cotizaciones y comparativos / registrar o corregir | Cotizaciones: ver / crear o editar |
| `POST cotizaciones/{id}/anular` | Anular con motivo | Cotizaciones: anular |
| `POST comparativos/{requisición}` | Guardar, proponer, aprobar o devolver | Cotizaciones: crear o editar / aprobar |
| `GET ordenes` / `PUT ordenes` | Órdenes y contratos visibles, sus revisiones y lo pendiente por ordenar / crear o editar un borrador | Órdenes o Contratos: ver / crear o editar |
| `POST ordenes/{id}/estado` | Enviar, aprobar, devolver, anular o modificar | Según la acción y el tipo |
| `GET cde/carpetas` / `POST cde/carpetas` | Revisar / preparar las carpetas de Compras en el CDE | Documentos: administrar |
| `GET documentos` | Documentos (de un registro con `entidadTipo` y `entidadId`, o todos los visibles), carpetas y tipos legales | Ver del módulo del registro (o Documentos: ver) |
| `POST documentos` | Registrar un documento y abrir su subida en Trimble | Documentos del módulo del registro |
| `POST documentos/{id}/contenido` | El servidor envía el archivo a Trimble (hasta 4 MB, misma huella) | Documentos del módulo |
| `POST documentos/{id}/confirmar` / `reintentar` | Preguntar a Trimble si ya está / reintentar sin duplicar | Documentos del módulo |
| `POST documentos/{id}/abrir` | Enlace de descarga de corta duración de Trimble | Documentos del módulo |
| `POST documentos/{id}/anular` | Anular con motivo (el archivo sigue en Trimble) | Documentos del módulo |
| `GET documentos/{id}/historial` | Los pasos de la carga con Trimble | Ver del módulo |
| `PUT documentos/tipos` | Tipos de documentos legales de proveedores | Documentos: administrar |
| `POST cde/prueba` | Un paso de la prueba de escritura en el CDE | Documentos: administrar |
| `GET recepciones` / `PUT recepciones` | Recepciones y órdenes emitidas con lo pendiente (sin precios) / registrar o editar un borrador | Recepción en obra: ver / crear o editar |
| `POST recepciones/{id}/estado` | Enviar, aprobar, devolver o anular | Según la acción |
| `GET panel` | Indicadores, estado de cada insumo y su ruta (solo con los módulos que el rol ve) | Panel: ver |
| `GET auditoria` | La auditoría con filtros | Auditoría: ver |

Errores (`code`): `sin-acceso`, `sin-permiso`, `propio`, `escalamiento`,
`rol-protegido`, `no-admin-trimble`, `no-miembro` (403/400); `ultimo-admin`,
`ya-activo`, `nombre-repetido`, `version-conflict` (409); `datos`,
`rol-no-valido` (400); `trimble-session` (401: recargar Trimble Connect).
Requisiciones: `auto-aprobacion`, `exceso-sin-permiso` (403);
`cantidad-excedida`, `estado-no-valido`, `linea-duplicada` (409);
`insumo-no-valido`, `cantidad-no-valida`, `motivo-requerido`,
`justificacion-requerida`, `sin-lineas`, `fecha-pasada` (400); `no-existe` (404).
Proveedores y cotizaciones: `nit-repetido`, `proveedor-no-activo`,
`cotizacion-duplicada`, `cotizacion-no-elegible`, `comparativo-cerrado`,
`requisicion-no-aprobada` (409). Órdenes: `doble-compromiso`,
`sin-proveedor-elegido`, `con-ordenes` (409); `objeto-requerido` (400).
Documentos: `carpetas-sin-preparar`, `documento-duplicado` (409);
`archivo-grande`, `archivo-distinto` (400). Recepciones: `orden-no-emitida`,
`recepcion-excedida`, `con-recepciones`, `bajo-lo-recibido` (409);
`rechazo-no-valido`, `fecha-futura` (400).

El código está en `lib/compras/` (`types`, `roles`, `accesos` con las
reglas puras, `validate`, `store` con Supabase o memoria, `service`,
`routes`, `client`, `formato`, `planificado`, `presupuestoLectura`,
`requisiciones`, `proveedores`, `cotizaciones`, `ordenes`, `cde` (la API de
Trimble), `documentos` (carpetas, nombres, expediente), `subida` (el lado del
navegador), `pdfOrden`, `recepciones`, `pdfRecepcion`, `panel` y `excelPanel`, con sus pruebas; `pruebas/trimbleFalso` es un
Trimble Connect falso que se comporta como su API) y `components/compras/`.

### Lo que sigue

Las ocho fases del plan están hechas. Falta probar de punta a punta dentro
de Trimble Connect real: la prueba de escritura en el CDE (pestaña
Documentos (CDE)) y el recorrido completo con personas de distintos roles.

---

## Control de Obra (proyecto)

Control de cantidades, costos, avance físico y calidad de la obra, ligado a
los elementos de los modelos 3D por IFCGUID + modelo + versión, con
empresas, licencias, roles y permisos, estructura de obra y bitácora de
auditoría. Es un producto **comercial y multiempresa**: cada empresa cliente
tiene su licencia y registra sus proyectos de Trimble Connect. Aparece en el
menú lateral del proyecto (`/control-obra`, `manifest-control-obra.json`) y
como panel del visor 3D (`/control-obra/visor`, `manifest-control-obra-visor.json`)
para medir desde el modelo.

La base se construyó según el diagnóstico y el diseño aprobados
([`docs/control-obra/diagnostico.md`](docs/control-obra/diagnostico.md) y
[`docs/control-obra/diseno.md`](docs/control-obra/diseno.md)): empresas,
licencias, personas, roles, accesos, estructura de obra y bitácora. Desde el
21-10-2026 el resto sigue el **plan de actas**
([`docs/control-obra/plan-actas.md`](docs/control-obra/plan-actas.md)), que
reemplazó las fases 4 a 8 del diseño: 1) flujos de aprobación y roles
(**hecha**), 2) ubicaciones y mediciones (**hecha**), 3) calidad, 4) actas al cliente y a
subcontratistas, 5) enlace con Presupuesto, 6) almacén, 7) costo real,
8) panel y estados en el visor.

Presupuesto y Compras son la fuente oficial del presupuesto, los precios y
los contratos: Control de Obra solo los lee y nunca escribe en
`presupuesto_*` ni `compras_*`. Con la fase 5, Presupuesto leerá las
mediciones de las actas aprobadas como fuente de su avance.

### Quién hace qué

Tres niveles de administración, separados de los permisos de obra:

- **Administrador técnico del producto**: los IDs de usuario de Trimble
  Connect que estén en la variable `CONTROL_OBRA_ADMINS` de Vercel (nunca un
  botón). Ve la pestaña **Empresas y licencias**: crea empresas (con NIT y
  dígito de verificación), registra los eventos de su licencia y nombra o
  quita a sus administradores por su correo de Trimble Connect. No entra a
  los datos de obra de las empresas. Para saber tu ID, abre Control de Obra
  en un proyecto donde no tengas acceso: la pantalla lo muestra con un botón
  "Copiar".
- **Administrador de la empresa**: registra proyectos, da accesos en ellos,
  configura los roles de la empresa, desactiva personas y configura la
  estructura de obra (la plantilla de la empresa y la de cada proyecto). La
  primera vez que abre Control de Obra queda ligado a su usuario por el
  correo con que lo nombraron (el correo lo da Trimble Connect con su sesión).
- **Administrador del proyecto**: da accesos y configura la estructura y la
  configuración de su proyecto. No nombra otros administradores ni cambia a
  otro administrador de proyecto.

Administrar **no da permisos de obra**: para reportar, verificar o aprobar
hace falta un rol en el proyecto, y **nadie se lo da a sí mismo**. Por eso el
administrador de la empresa nombra a un administrador de proyecto, y este le
da su rol operativo a él.

### Licencias

Cada cambio de la licencia es un **evento nuevo** del historial (activación,
renovación, cambio de plan o límites, suspensión, reactivación); nada se
sobrescribe ni se borra, y la vigente es la última. Lleva plan, desde,
hasta (último día con acceso; vacía = sin vencimiento), proyectos y personas
activas permitidos, módulos contratados y soporte. Suspender y reactivar
piden motivo.

- Estados: activa, por vencer (15 días antes), vencida, suspendida, empieza
  más adelante, sin licencia, empresa desactivada. **Solo activa, por vencer
  y sin vencimiento dejan trabajar**: en los demás nadie de la empresa entra,
  tampoco sus administradores; los datos se conservan.
- Los módulos se venden por grupos (estructura y modelos 3D; mediciones,
  actas y avance físico; costos; almacén y consumo de materiales; calidad;
  documentos; reportes); panel, bitácora y accesos vienen siempre. El grupo
  de almacén se agregó con el plan de actas: una licencia registrada antes no
  lo incluye hasta que el administrador técnico registre un evento "Cambio de
  plan o límites" con él. Un permiso de un módulo no contratado no sirve aunque el
  rol lo tenga, y la API responde `modulo-no-contratado`.
- Un proyecto activo pertenece a **una sola empresa**. Registrar un proyecto
  ocupa un cupo; retirarlo (con motivo) lo libera y conserva sus datos.
  Cada persona activa de la empresa ocupa un cupo de personas; desactivarla
  lo libera.

### Roles y matriz de permisos

Un permiso es un módulo con una acción (ver, crear o reportar, editar,
verificar, aprobar o aceptar, anular o revocar, adjuntar documentos,
exportar, configurar): 95 permisos, ya con los módulos de las fases
siguientes para dejar los roles listos (con el plan de actas llegaron Actas
al cliente, Actas de subcontratistas y Almacén, y Cantidades pasó a llamarse
Mediciones de obra). Cada empresa nace con nueve roles iniciales (los cinco
del documento y cuatro más); su matriz se puede cambiar, se pueden crear
otros, y se desactivan, no se borran.

| Rol inicial | Para qué |
|---|---|
| Director de proyecto | Consulta indicadores y aprueba según sus atribuciones |
| Residente de obra | Reporta cantidades, avance y observaciones (no verifica lo suyo) |
| Profesional de costos | Costos autorizados y cortes de avance |
| Inspector de calidad | Inspecciones, ensayos, no conformidades; verifica cantidades |
| Auditor | Consulta todo, incluida la bitácora |
| Responsable técnico de calidad | Aprueba criterios de aceptación y ensayos; cierra no conformidades |
| Laboratorio | Muestras y resultados de ensayos |
| Interventoría | Interventoría o cliente: consulta y aprueba en su paso las actas al cliente y el cierre de no conformidades; no ve subcontratos, costos ni almacén |
| Almacenista | Elabora los vales de salida y consulta existencias y consumos (no aprueba sus vales) |

Las empresas creadas antes del plan de actas reciben Interventoría y
Almacenista al volver a ejecutar el SQL (queda en la bitácora como
"Actualización de Control de Obra"). A sus otros roles **no se les cambia
nada solo**: en **Administración → Roles y permisos**, un rol inicial al que
le faltan los permisos de los módulos nuevos muestra un aviso con la lista y
el botón **Marcarlos**; quedan solo si el administrador de la empresa guarda.

### Reglas que nadie se salta

Se revisan en el servidor y otra vez en PostgreSQL, con un candado por
empresa:

- **Se niega por defecto**: sin empresa con licencia vigente, sin rol
  vigente o sin el permiso, la respuesta es 403 y el intento queda en la
  bitácora. Los permisos y la licencia se leen en **cada solicitud**, sin
  caché: revocar, desactivar a la persona o suspender la licencia corta el
  acceso en la siguiente acción.
- Nadie cambia su propio acceso, ni el rol que tiene asignado, ni su
  licencia; nadie nombra un administrador de su nivel o superior.
- **La empresa la deduce el servidor** del proyecto: el navegador nunca la
  envía, así no hay forma de pedir datos de otra empresa.
- Todas las tablas llevan `empresa_id` y `project_id` con **claves foráneas
  compuestas**: la base de datos impide ligar un acceso, un rol o un valor de
  la estructura a otra empresa u otro proyecto, aunque el servidor se
  equivocara. Una prueba revisa que cada consulta del servidor lleve los dos
  filtros.
- El servidor **solo puede leer** las tablas (y agregar filas a la
  bitácora): todo cambio pasa por funciones de la base de datos que revisan
  las reglas (`security definer`), así ni con la clave del servidor se escribe
  saltándose las reglas.
- Guardar sobre un cambio de otra persona responde 409 `version-conflict`.

### Flujos de aprobación

Pestaña **Flujos de aprobación** (la configuran los administradores de la
empresa o del proyecto; la consultan quienes tienen Accesos: ver). Por cada
tipo de documento (actas al cliente, actas de subcontratistas, inspecciones
de calidad, cierre de no conformidades y vales de salida, los de los módulos
que tenga la licencia) se definen de 2 a 6 pasos, cada uno con su nombre
("Elabora", "Preaprueba", "Aprueba") y el rol que lo atiende. Ejemplo
sugerido para las actas al cliente: Residente de obra (elabora) → Director
de proyecto (preaprueba) → Interventoría (aprueba).

- **Configurar** propone el flujo sugerido (sale de los roles iniciales); se
  cambia el nombre o el rol de cada paso, se ordenan, se agregan o se
  quitan. Muestra quiénes tienen hoy cada rol y avisa si un paso quedaría sin
  nadie que lo atienda.
- Cada rol necesita el permiso del módulo: el del primer paso, crear
  (editar, en el cierre de no conformidades); los demás, aprobar. Si no lo
  tiene, la pantalla lo dice y no deja guardar ("el rol Residente de obra no
  tiene permiso de crear en actas al cliente").
- Reglas al recorrer un flujo (en el servidor y en PostgreSQL): el primer
  paso elabora y envía; los siguientes aprueban, el último en firme;
  **devolver exige motivo y regresa al paso anterior**, no al principio (al
  paso 0 el documento queda devuelto a quien lo elabora); **quien elabora no
  aprueba lo suyo y una persona firma un solo paso del mismo documento**;
  un documento enviado guarda la copia del flujo con que salió, así cambiar
  el flujo no altera lo que ya está en trámite. Cada envío, aprobación,
  devolución o anulación queda en un historial que no se puede cambiar
  (`obra_aprobaciones`) y en la bitácora.
- Sin flujo configurado, ese tipo de documento no se puede enviar a
  aprobación. Los documentos llegan en las fases siguientes (inspecciones y
  cierre de no conformidades en la 3, actas en la 4, vales en la 6).

### Mediciones de obra

Lo ejecutado se mide por partida del presupuesto, con su ubicación y quién lo
hizo. Pestaña **Mediciones de obra** (permiso Mediciones de obra: ver) y panel
**Control de Obra** del visor 3D.

- **Desde el modelo** (panel del visor): se busca la partida, se seleccionan
  los elementos y la tabla muestra lo que da cada uno según Presupuesto (la
  misma regla de metrado: la cantidad que tiene el elemento en esa partida),
  cuánto lleva medido y el % que se mide ahora (por defecto lo que le falta;
  "Mismo % para todos" lo aplica a la vez). Solo se miden elementos
  **asociados a esa partida en Presupuesto**; los demás se avisan ("asócialos
  allí o mídelos a mano"), y los que ya están al 100 % se dejan fuera.
- **A mano** (botón **＋ Medición a mano**): para lo que no está modelado, con
  memoria de cantidades: cada línea es veces × largo × ancho × alto, sin
  contar las dimensiones vacías (solo veces = un conteo; veces negativo
  descuenta un vano).
- **Ubicación obligatoria**: un valor de cada nivel de la estructura de obra
  (Torre 1 · Piso 2). Un piso solo se puede elegir dentro de su torre. En
  Proyecto y estructura de obra se marcan los niveles que toda medición debe
  indicar. Desde el modelo, la ubicación se sugiere con la memoria de
  cantidades de Presupuesto (la columna con la misma propiedad del modelo o el
  mismo nombre que el nivel); si los elementos están en ubicaciones distintas
  se avisa: una medición tiene una sola ubicación.
- **Quién la ejecutó**: un contrato aprobado en Compras que tenga un insumo de
  subcontrato o mano de obra del APU de la partida (también dentro de
  subpartidas, y no destinado a otra partida), o **obra propia**. Una partida
  puede tener varios subcontratistas (por pisos, por ejemplo): cada medición
  dice el suyo.
- **Regla del 100 %**: un elemento se puede medir por partes (50 % y luego
  50 %) y pagar en varias partidas (1.1 Muros y 2.1 Lavada de muro), pero por
  elemento y partida lo medido en mediciones sin anular nunca pasa del 100 %.
  Se revisa en el servidor, en la función de la base de datos con un bloqueo
  por proyecto y otra vez con un trigger que revisa al final de la
  transacción, aunque alguien escriba directo en la tabla.
- Cada medición se numera (MED-0001), copia la partida (número, descripción,
  unidad), el contrato y el texto de la ubicación con que se registró, y el
  modelo y su versión de cada elemento. Las cantidades las calcula la base de
  datos (4 decimales). La fecha no puede ser futura.
- **Estados**: registrada (se puede cambiar, con versión), en acta y aprobada
  (llegan con las actas, fase 4), anulada (con motivo; no se borra y sus
  elementos vuelven a quedar disponibles). Permisos: crear para registrar,
  editar para cambiar, anular para anular (el residente registra; el
  director anula).
- **Por partida**: contratado (metrado del presupuesto), medido y %; lo que
  pasa del 100 % se ve en rojo (mayor cantidad).
- **Ver en 3D** abre el visor y su panel selecciona los elementos de la
  medición (tarea de un solo uso, 30 minutos).
- Todo queda en la bitácora; nada se escribe en el modelo, en Presupuesto ni
  en Compras.

### Estructura de obra

Pestaña **Proyecto y estructura de obra** (permiso Estructura: ver; la
cambian los administradores):

- **Configuración del proyecto**: responsable técnico de calidad (aprueba
  los criterios de aceptación en la fase 6), tolerancia entre cantidad
  reportada y verificada (%) y si se permite "aceptado con observaciones"
  (apagado por defecto).
- **Niveles**: capítulo, actividad y paquete de trabajo vienen de
  Presupuesto y no se duplican. Los demás (torre, etapa, zona, nombre de
  zona, nivel, frente, disciplina y los que agregue la empresa) los define la
  plantilla de la empresa, que cada proyecto hereda y puede reemplazar con su
  propio nivel de la misma clave. Cada nivel dice de dónde sale su valor:
  propiedad del modelo (solo lectura), atributo de Propiedades por IFCGUID, o
  asignación a mano. Un nivel no puede ser su propio superior.
- **Valores** de cada nivel (Torre 1, Piso 5…), dentro de su valor superior,
  con responsable (del equipo del proyecto), inicio, fin, estado y nota. Un
  valor no se repite dentro del mismo valor superior (sin importar
  mayúsculas): el Piso 2 de cada torre es otro lugar. No se borra: se deja
  inactivo.
- **Traer ubicaciones de la EDT**: los paquetes de trabajo por ubicación de la
  EDT de la programación (Nivel = PISO 2) proponen los valores que faltan en
  el nivel que corresponde a esa columna de la memoria; se marca cuáles crear
  y dentro de qué valor superior. Nada se crea sin confirmar.
- **Niveles obligatorios de la ubicación** de las mediciones, en la
  configuración del proyecto.

### Bitácora

Pestaña **Bitácora** (permiso Bitácora: ver solo de este proyecto; los
administradores de la empresa ven toda la empresa). Cada fila: posición,
fecha y hora (Colombia), quién, qué, sobre qué, resultado (hecho, negado,
error) y el detalle (antes → después, motivo). Quedan todos los cambios y
todos los intentos negados, incluido entrar sin acceso. Nunca guarda tokens
ni secretos.

Es **inmodificable** en tres capas: el rol de servicio solo tiene `select,
insert`; triggers rechazan `update`, `delete` y `truncate` aunque alguien
recupere esos permisos; y cada fila guarda la **huella SHA-256 de la
anterior** (una cadena por empresa, otra para el administrador técnico),
calculada por PostgreSQL. El botón **Verificar integridad** recalcula la
cadena: si alguien cambió o borró una fila a mano desde el SQL Editor, dice
desde qué fila no cuadra.

### Esquema de la base de datos

[`supabase/control-obra.sql`](supabase/control-obra.sql) (se puede volver a
ejecutar sin perder datos; va por bloques numerados y cada bloque queda en
`obra_migraciones`). RLS activado sin políticas en todas las tablas.

| Tabla / función | Contenido |
|---|---|
| `obra_empresas` | Empresas: razón social, NIT y dígito, activa, versión |
| `obra_licencias` | Historial de la licencia (solo inserción): evento, plan, vigencia, cupos, módulos, suspendida, motivo, soporte |
| `obra_empresa_proyectos` | Proyectos de Trimble registrados por cada empresa (uno activo por proyecto) |
| `obra_roles` | Roles de la empresa con sus permisos (solo los válidos) |
| `obra_usuarios` | Personas de la empresa: usuario de Trimble (o invitado por correo), administrador de la empresa, activa |
| `obra_asignaciones` | El rol de cada persona en cada proyecto: administrador del proyecto, desde, hasta, activo |
| `obra_config` | Por proyecto: responsable técnico, tolerancia, aceptado con observaciones |
| `obra_niveles` / `obra_nodos` | Niveles de la estructura (plantilla o proyecto) y sus valores |
| `obra_bitacora` | La bitácora encadenada (solo inserción) |
| `obra_mediciones` | Mediciones: número, partida (copia), contrato o obra propia, ubicación (valor de cada nivel y su texto), fecha, origen, cantidad, estado, motivo, versión |
| `obra_medicion_elementos` | Elementos del modelo de cada medición: modelo, versión, IFCGUID, % medido, cantidad del modelo y cantidad (la partida repetida con clave compuesta, para la regla del 100 %) |
| `obra_medicion_lineas` | La memoria de cantidades de las mediciones a mano |
| `obra_consecutivos` | Último número por proyecto y tipo de documento |
| `obra_vistas` | Lo que el panel del visor debe seleccionar al abrirse (un uso, 30 minutos) |
| `obra_flujos` | Por proyecto y tipo de documento: los pasos del flujo de aprobación (nombre y rol), versión |
| `obra_aprobaciones` | Cada envío, aprobación, devolución o anulación de un documento (solo inserción; devolver y anular con motivo) |
| `obra_migraciones` | Los bloques del SQL ya ejecutados |
| `obra_permisos_de(empresa, proyecto, persona)` | Permisos vigentes hoy, recortados a la licencia |
| `obra_licencia_usable`, `obra_es_admin_empresa`, `obra_es_admin_proyecto` | Las condiciones que revisan las funciones |
| `obra_guardar_*`, `obra_registrar_licencia`, `obra_vincular_*`, `obra_desvincular_proyecto` | Los cambios, con sus reglas y su fila de bitácora |
| `obra_bitacora_verificar(cadena)` | Recalcula una cadena y dice dónde se rompe |
| `obra_guardar_medicion`, `obra_anular_medicion` | Registrar, cambiar o anular una medición, con permisos, ubicación, cantidades y la regla del 100 % |
| `obra_medicion_elementos_100`, `obra_mediciones_revisar` | Triggers diferidos: el 100 % por elemento y partida, la cantidad igual a la suma, una anulada no vuelve |
| `obra_guardar_flujo` | Guarda un flujo revisando roles activos con el permiso del módulo y la licencia |
| `obra_flujo_accion` | El recorrido de un documento por su flujo (lo usan las funciones de cada documento; el servidor no la llama directo) |

### API

Todas bajo `/api/control-obra`, con `?projectId=` y el token de Trimble
(`Authorization: Bearer`).

| Ruta | Qué hace | Quién |
|---|---|---|
| `GET estado` | Quién eres, la empresa, su licencia, tu acceso y a quién pedirlo | Cualquiera del proyecto (sin acceso deja registro) |
| `POST vincular` / `POST desvincular` | Registrar o retirar (con motivo) el proyecto | Administrador de la empresa que sea ADMIN del proyecto en Trimble |
| `GET accesos` | Roles, personas y accesos del proyecto | Administradores o Accesos: ver |
| `PUT accesos/asignaciones` | Dar, cambiar o revocar un acceso | Administradores |
| `PUT accesos/roles` / `PUT accesos/usuarios` | Roles de la empresa / activar o desactivar una persona | Administrador de la empresa |
| `GET contactos` | Equipo del proyecto en Trimble | Administradores |
| `GET estructura` | Niveles, plantilla, valores y configuración | Estructura: ver o administradores |
| `PUT estructura/niveles` / `PUT estructura/nodos` / `PUT config` | Cambiar la estructura y la configuración | Administradores (la plantilla, solo el de la empresa) |
| `GET bitacora` / `POST bitacora/verificar` | Consultar y verificar | Bitácora: ver o administrador de la empresa |
| `GET mediciones` / `PUT mediciones` | Mediciones con las partidas del presupuesto, los contratos aprobados y la estructura / registrar o cambiar | Mediciones: ver / crear o editar |
| `POST mediciones/anular` | Anular con motivo | Mediciones: anular |
| `POST mediciones/elementos` | Los elementos seleccionados según la partida: asociados, cantidad, % medido, ubicación sugerida | Mediciones: crear |
| `GET vistas` / `POST vistas` | Tomar o pedir los elementos a seleccionar en el visor | Mediciones: ver |
| `GET estructura/edt` | Valores de la estructura propuestos por la EDT | Administradores |
| `GET flujos` / `PUT flujos` | Consultar los flujos de aprobación / guardar el de un tipo de documento | Accesos: ver o administradores / administradores |
| `GET/PUT admin/empresas`, `GET/POST admin/licencias`, `PUT admin/administradores`, `GET admin/bitacora`, `POST admin/bitacora/verificar` | Empresas, licencias y administradores | Administrador técnico |

Errores (`code`): `sin-acceso`, `sin-permiso`, `no-admin`,
`solo-admin-tecnico`, `solo-admin-empresa`, `es-administrador`, `propio`,
`licencia-no-vigente`, `modulo-no-contratado`, `no-admin-trimble`,
`otra-empresa`, `paso-ajeno`, `auto-aprobacion` (403); `ya-vinculado`,
`cupo-proyectos`, `cupo-usuarios`, `usuario-inactivo`, `nombre-repetido`,
`nit-repetido`, `clave-repetida`, `valor-repetido`, `version-conflict`,
`sin-flujo`, `estado-no-permite`, `supera-100` (409); `datos`, `no-miembro`,
`rol-no-valido`, `nivel-no-valido`, `padre-no-valido`, `motivo-requerido`,
`flujo-no-valido`, `fecha-futura`, `ubicacion-no-valida`,
`cantidad-no-valida`, `partida-no-valida`, `contrato-no-valido`,
`elemento-no-asociado` (400); `sin-empresa` (404); `trimble-session` (401: recargar Trimble Connect).

El código está en `lib/control-obra/` (`types`, `roles`, `licencias`,
`accesos`, `estructura`, `flujos` y `mediciones` con las reglas puras, `bitacora` (la cadena),
`formato`, `validate`, `store` con Supabase o memoria, `service`, `routes`,
`client`, con sus pruebas) y `components/control-obra/` (`PanelControl` es el
panel del visor). Lo que se lee de Presupuesto y de Compras está en
`lib/lecturas/` (`presupuesto.ts`, `compras.ts`, `metrado.ts`): solo
consultas GET, con una prueba que lo verifica; Compras usa el mismo lector
del presupuesto.

### Instalar y poner en marcha

1. En Supabase → SQL Editor, ejecuta `supabase/control-obra.sql` (cada vez
   que cambie: se puede volver a ejecutar sin perder datos).
2. En Vercel → Settings → Environment Variables, agrega
   `CONTROL_OBRA_ADMINS` con tu ID de usuario de Trimble Connect (varios,
   separados por coma) y vuelve a desplegar.
3. Instala `https://trimble-docs.vercel.app/manifest-control-obra.json` en
   el proyecto (Configuración del proyecto → Apps & Capabilities → Add
   Custom) y, para medir desde el modelo,
   `https://trimble-docs.vercel.app/manifest-control-obra-visor.json` (panel
   del visor 3D).
4. Ábrelo: en **Empresas y licencias** crea la empresa, registra la
   activación de su licencia y nombra a su administrador por correo.
5. El administrador de la empresa abre Control de Obra en un proyecto donde
   sea ADMIN en Trimble Connect, lo registra, nombra a un administrador del
   proyecto y da los accesos.

---

## Requisitos BIM (LOIN) (proyecto)

Define **qué se modela, con qué nivel de detalle y con qué información** en
cada disciplina y etapa del proyecto, para después auditar los modelos 3D
contra eso. Se apoya en el nivel de información necesaria (LOIN, ISO
7817-1:2024): el requisito se define por propósito, hito, actor que entrega y
objeto, y se divide en información geométrica (detalle, dimensionalidad,
ubicación, apariencia y comportamiento paramétrico), información alfanumérica
y documentación.

Se construye por fases. Están la **fase 1** (catálogo de parámetros,
disciplinas, elementos a modelar con sus imágenes y parámetros exigidos,
Excel y plantillas), la **fase 2** (etapas y matriz LOIN, con exportación a
Excel y PDF para el BEP), la **fase 3** (panel del visor 3D: modelos por
disciplina, reglas de asociación, "Probar regla", asociación manual y objetos
sin clasificar), la **fase 4** (auditoría de cumplimiento con colores en el
visor, detalle por objeto, excepciones, historial e informes en Excel y PDF)
y la **fase 5** (exportar los requisitos de una etapa a IDS e importar un
IDS). Un solo manifiesto (`manifest-loin.json`) la pone en el menú
lateral del proyecto (`/loin`) y en el panel de extensiones del visor;
`manifest-loin-visor.json` (`/loin/visor`) es el respaldo solo para el visor.

La barra azul dice el proyecto, quién eres y tu rol, y lleva a ⚙ Configuración.
Cada pestaña con datos tiene un **contador** (al pasar el mouse dice qué
cuenta): parámetros activos; disciplinas y elementos activos ("10 · 52");
celdas de la matriz con exigencia (de elementos y etapas activos); y
auditorías guardadas completas. Se actualizan al guardar y al cambiar de
pestaña. En una ventana angosta las pestañas se deslizan y Configuración queda
solo con su icono.

Reglas que no cambian:

- **Nunca escribe en los Property Sets ni en los UDA de Trimble Connect.** La
  auditoría solo lee los modelos; lo propio (resultados, excepciones) va a
  Supabase, ligado a cada objeto por su IFCGUID.
- **Las auditorías guardadas no se borran ni se cambian**, y las excepciones
  no se borran: se revocan con su motivo.
- **Nada del catálogo, las disciplinas, las subdisciplinas, las unidades, los
  elementos ni las plantillas se borra: se desactiva.** La base de datos también rechaza el borrado. Las
  imágenes sí se pueden quitar (son una ayuda, no un requisito).
- **Nada se sobrescribe en silencio**: al importar, lo que cambiaría un
  parámetro existente se muestra y se decide fila por fila.
- Guardados con versión: si otra persona guardó antes, sale el aviso y los
  cambios siguen en pantalla.

### Catálogo de parámetros (diccionario de datos)

Pestaña **Catálogo de parámetros**: arriba el buscador (código, N°, nombre,
descripción) y los botones; debajo los filtros por TDI, NDI, origen del dato,
"equivalencias por confirmar" (con cuántas quedan) e inactivos. Un filtro en
uso se ve en azul y "Quitar filtros" los limpia. La tabla va por páginas (10,
25, 50 o 100 filas).

- Un clic en una fila, o su lápiz, abre la ficha del parámetro. El menú "…"
  confirma de una vez las equivalencias sugeridas de esa fila y la desactiva o
  activa. La columna Acciones queda fija si la tabla no cabe.
- El TDI va en violeta y el NDI en verde, más oscuro mientras más alto es el
  nivel. De las equivalencias se ven dos (la primera sugerida, si hay) y "+n";
  todas salen al pasar el mouse.
- Las casillas marcan filas, también entre páginas. Por ahora solo se cuentan:
  son para las acciones en lote que vengan.
- Quien solo consulta no ve casillas ni botones de editar: abre la ficha en
  modo lectura y exporta.

- **Cargar listado DYCO** compara los 89 parámetros del listado DYCO con el
  catálogo: los que faltan entran (marcados) y los que existen con datos
  distintos se muestran con sus diferencias (sin marcar). Volver a pulsarlo
  no cambia nada si el catálogo ya los tiene. Los cuatro que no traían N°
  quedaron con 86 (Espacio), 87 (Clasificación de ocupación según NSR-10),
  88 (Bloque o etapa) y 89 (Paquete de trabajo o conjunto); el código interno
  es `DYCO-` + N°.
- Correcciones aprobadas del listado: Decripcion → Descripción,
  permehabilidad, contructor, famila, deriba, grnade, compañia,
  DEMOLISION → DEMOLICION y las tildes de los nombres. Cada parámetro guarda
  además una equivalencia con su nombre original del listado, así que un
  modelo con "Decripcion" o "Codigo de proyecto" se sigue encontrando.
- Ficha: código interno, N°, nombre, descripción, **TDI** (grupo), **NDI**
  (uno de los niveles del catálogo, acumulativo), **origen del dato** (Automática / A ingresar / Por
  definir), **tipo de dato** (texto, número con unidad, sí/no, fecha, lista
  de valores), regla de valor, equivalencias de lectura, URI IDS / bSDD y
  activo. Los tipos de dato de la semilla salen de la descripción del
  listado (los TRUE/FALSE son sí/no, Estado del elemento y Función de la
  edificación son listas, las medidas son números en unidades SI); son
  editables.
- **Regla de valor**: siempre se exige que no esté vacío. Los valores de
  relleno ("N/A", "-", "Default"…, editables en ⚙) solo cuentan en texto y
  listas: **un 0 en un número es válido** (el listado dice que una
  inclinación de 0° es un plano horizontal) salvo que el mínimo lo impida.
  Números: mínimo y máximo. Texto: patrón (expresión regular sobre el valor
  completo; Espacio trae `[A-ZÑ0-9_ ]+`, mayúsculas sin tildes). Listas: solo
  sus valores, sin distinguir mayúsculas ni tildes. **Probar un valor** dice
  al momento si un valor cumple y por qué no.
- **Equivalencias de lectura**: dónde se busca el parámetro en el modelo, en
  orden de preferencia (se usa la primera que tenga valor):
  `Pset_WallCommon.LoadBearing`, `Datos de identidad.Capacidad de carga`,
  `*.Capacidad de carga` (cualquier grupo), `Qto_*BaseQuantities.NetVolume`
  (comodín en el grupo) o `@Name` (atributo IFC). Los nombres no distinguen
  mayúsculas ni tildes. Las equivalencias IFC que propuso la app quedan
  **sugeridas** hasta que alguien pulse Confirmar; se revisaron contra las
  definiciones de IFC 4.3 de buildingSMART (por ejemplo, el espesor de una
  losa es `Qto_SlabBaseQuantities.Width`; su Depth es una medida en planta).
  "Resistencia al Fuego" (sí/no en DYCO) no lleva `FireRating`, que en IFC es
  un texto ("2h"): ese va con "Tiempo de resistencia al fuego (horas)".
- **Grupos TDI**: A proyecto / administrativo, B dimensiones y cantidades,
  C ubicación y espacios, D identificación y materiales, E producto y
  fabricante, J sistemas (MEP), K requisitos técnicos, seguridad y ocupación,
  L programación (4D). Los nombres se editan en ⚙ Configuración; una letra
  que usa algún parámetro no se puede quitar.
- **Niveles NDI**: de fábrica NDI-1, NDI-2 y NDI-3 (los del listado DYCO, sin
  nombre). En ⚙ Configuración se configuran como los grupos TDI: cuántos hay
  y con qué número (del 1 al 9; se elige el número del nivel nuevo en la
  lista), con un nombre opcional ("NDI-4 · Operación y mantenimiento") que se
  ve en las listas y al pasar el mouse. Son del catálogo, así que valen para
  todos los proyectos que usan la misma base. El NDI sigue siendo acumulativo
  por número: una etapa que pide NDI-4 exige los parámetros de nivel 4 o
  menor. **Un nivel en uso no se puede quitar**: el aviso dice cuántos
  parámetros del catálogo, elementos (con un NDI propio en algún parámetro),
  plantillas y celdas de la matriz lo usan, contando los otros proyectos que
  usan el mismo catálogo. Al guardar un parámetro, un elemento o una celda
  solo se aceptan niveles del catálogo. Si un proyecto cambia de base y
  trae un nivel que la nueva no tiene, se ve como "NDI-n (no configurado)":
  no se cambia solo y no se puede volver a guardar hasta elegir otro nivel o
  agregarlo a la base.
- **Exportar Excel**: hoja "1. Lista de parámetros DYCO" con las columnas del
  listado (N°, TDI, NDI, Dato, Parámetro, Descripción) y después las que
  agrega la app (código, tipo, unidad, valores, mínimo, máximo, patrón,
  equivalencias, URI, activo), más las hojas Grupos TDI, Niveles NDI e
  Instrucciones.
  Sirve de plantilla para importar.
- **Importar Excel**: busca la hoja con la columna "Parámetro" (el listado
  original, con su título arriba, también sirve). Reconoce cada fila por su
  código, luego por N° y luego por nombre; **solo compara y cambia las
  columnas que trae el archivo** (importar el listado original no borra las
  equivalencias). Las filas con errores se listan y no se importan. Cada
  envío de hasta 200 parámetros se guarda completo o no se guarda.

### Disciplinas y elementos

Pestaña **Disciplinas y elementos**: a la izquierda el árbol de disciplinas y
a la derecha los elementos a modelar de la rama elegida, en tarjetas (tres por
fila, menos si no caben) con su imagen o un dibujo de su clase IFC, código,
clase, cuántos parámetros exige por NDI, su LOD y dónde se modela.

- **Subdisciplinas** (un solo nivel): "+ Subdisciplina" al final de cada
  disciplina abierta, con el código siguiente propuesto (ARQ-03). Al elegir la
  disciplina se ven todos sus elementos; al elegir una rama, solo los suyos.
  Los que no tienen quedan en "Sin subdisciplina" y se pasan desde el menú "…"
  de la tarjeta o en la ficha. Si una subdisciplina se desactiva, sus
  elementos se ven en "Sin subdisciplina". Solo organizan: la matriz, los
  modelos y la auditoría siguen siendo por disciplina.
- **Unidades estructurales** (torres, bloques, sectores del proyecto): la
  barra sobre las tarjetas filtra las tarjetas y los conteos del árbol; "+
  Unidad" crea una y el lápiz de la elegida la renombra o desactiva. Un
  elemento puede estar en varias; **sin ninguna marcada vale para todas**. La
  unidad **solo filtra**: lo que se exige (LOD, NDI) es el mismo en todas.
- **LOD de la tarjeta**: el LOD es de cada etapa de la matriz, así que se
  muestra el rango ("LOD 100–350") y al pasar el mouse el de cada etapa.
- **Buscador** (a la derecha): busca por elemento, clase IFC, disciplina o
  subdisciplina en todo el proyecto, dentro de la unidad elegida.

- **Cargar disciplinas sugeridas** agrega las que el proyecto no tenga
  (se reconocen por código): General, Arquitectura, Estructura,
  Hidrosanitaria, Eléctrica, Mecánica, Red contra incendio, Gas,
  Telecomunicaciones y Urbanismo, con unos 50 elementos usuales y su clase
  IFC. Los parámetros empiezan vacíos, salvo **Información del proyecto**
  (General, IfcProject), que exige los 14 parámetros TDI-A NDI-1: los datos
  del proyecto se piden a ese objeto y no a cada muro.
- Ficha del elemento, en tres pestañas:
  - **Ficha**: código, nombre, disciplina, subdisciplina, unidades
    estructurales donde se modela, clase IFC (con lista de las
    usuales), tipo predefinido, clasificación (OmniClass / Uniclass y código)
    y notas de modelado (por capas, por nivel, uniones, qué no se modela).
  - **Parámetros exigidos**: se agregan del catálogo con buscador, o con
    **Agregar todos los NDI-n del grupo TDI-X**. Cada uno es obligatorio u
    opcional y puede tener **su propio NDI o su propia regla solo para este
    elemento** (p. ej. Grosor de losa entre 0.08 y 0.50 m). El NDI es
    acumulativo: cuando una etapa pida NDI-2, el elemento deberá tener sus
    parámetros de nivel 2 o menor. Arriba se ve cuántos parámetros tiene en
    cada nivel del catálogo.
  - **Imágenes**: hasta 6 por elemento (PNG, JPG o WebP). Se reducen en el
    navegador a 1600 px por lado (WebP, o JPEG si el navegador no escribe
    WebP) antes de subirlas: una foto de celular de varios MB queda en unos
    cientos de KB. El servidor
    revisa que el archivo sea de verdad una imagen (por sus primeros bytes) y
    lo guarda en el bucket **privado** `loin-imagenes` de Supabase Storage;
    el navegador solo recibe enlaces firmados que vencen en una hora.
- **Plantillas…**: una disciplina completa (subdisciplinas, elementos,
  parámetros exigidos, notas e imágenes; no las unidades, que son de cada
  proyecto) se guarda como plantilla en el proyecto base del catálogo
  y cualquier proyecto con la misma base la copia con **Usar en este
  proyecto**. La copia es independiente; si el código ya existe se le agrega
  -2, -3…; los parámetros que el catálogo del proyecto no tenga se dejan
  fuera y se avisa. Las plantillas se desactivan, no se borran.

### Etapas y matriz LOIN

Pestaña **Matriz LOIN**: una fila por elemento activo (agrupados por
disciplina) y una columna por etapa activa. Cada celda dice qué se exige a
ese elemento en esa etapa: **LOD** (detalle geométrico, 100 / 200 / 300 /
350 / 400 / 500), **NDI** (nivel de información, acumulativo), **propósito**
(coordinación, cantidades, licencia, construcción…; se pueden agregar otros)
y **actor responsable** (quién entrega), más una nota opcional.

- **Filtros**: elemento, disciplina y **unidad estructural** (los elementos que
  se modelan allí; lo que se exige es lo mismo en todas las unidades). El
  resumen "52 elementos × 5 etapas · 148 de 260 celdas con exigencia (57 %)" y
  las exportaciones van con el filtro puesto; el Excel y el PDF lo dicen en su
  título y en el nombre del archivo, y el IDS cuando es por unidad.
- **Disciplinas que se abren y se cierran** ("Cerrar todas" en el encabezado):
  cerradas siguen mostrando cuántos elementos piden algo en cada etapa ("7 de
  10") y un triángulo si adentro hay celdas por revisar. Al buscar o revisar
  se ven abiertas.
- **Etapas…**: código, nombre, **fecha del hito** (DD-MM-AAAA) y orden
  (↑ ↓). **Cargar etapas sugeridas** agrega Anteproyecto, Proyecto / diseño
  de detalle, Licencia, Construcción y As-built / entrega a operación. Las
  etapas se desactivan, no se borran.
- **Clic en una celda**: se eligen el LOD (con su descripción corta) y el
  NDI (un botón por cada nivel del catálogo, con su nombre al pasar el
  mouse); cada botón de NDI dice cuántos parámetros exigiría ese elemento
  ("NDI-2 · 20 parám.") y abajo cuántos son obligatorios y opcionales. **No
  se exige en esta etapa** deja la celda sin LOD ni NDI (no se borra).
- **Asignar a todos** (fila de cada disciplina, en cada etapa): el mismo LOD,
  NDI, propósito y actor para todos los elementos de la disciplina.
- **Copiar de la anterior** (encabezado de cada etapa): cada elemento toma lo
  que pide en la etapa anterior.
- **Con un filtro puesto, las dos cambian solo los elementos que se ven**, y
  la ventana lo dice.
- En las dos acciones masivas se muestra antes cuántas celdas vacías se
  llenan, cuántas ya tienen esos valores y cuántas **ya piden otra cosa**:
  esas no se tocan salvo que se marque "Cambiar también…".
- **Colores**: un solo azul, de claro (LOD 100) a oscuro (LOD 500); gris
  claro si solo se pide NDI, y "—" si no se exige. Cada celda dice además su
  texto ("LOD 300 · NDI-2"), así que no depende solo del color. Al pasar el
  mouse se ven el detalle, los parámetros, el propósito y el actor.
- **Celdas por revisar**: la celda se marca en amarillo si el LOD o el NDI
  bajan respecto a una etapa anterior, o si pide un NDI y el elemento no tiene
  parámetros exigidos de ese nivel (el motivo sale al pasar el mouse). Una
  franja dice cuántas hay y por qué; **Revisar** deja solo esas filas y vuelve
  sola a la matriz completa cuando no queda ninguna.
- **Exportar Excel** (para el BEP): hoja "Matriz LOIN" con los colores y la
  leyenda, "Detalle por celda" (LOD, NDI, propósito, actor, nota y cuántos
  parámetros), "Información exigida" (cada parámetro que cada elemento debe
  llevar en cada etapa, con su regla y dónde se lee) y "Etapas".
- **Exportar PDF**: la matriz con sus colores en hojas horizontales (A3
  cuando hay más de 6 etapas), con leyenda, el encabezado repetido en cada
  página, la disciplina repetida si continúa y "Página x de y".
- Las descripciones de LOD son un resumen propio de la convención BIMForum
  (sus definiciones completas tienen derechos de la AIA, G202-2013; el 350
  es de BIMForum). El LOD no se puede medir automáticamente en el modelo:
  queda como requisito declarado; la auditoría (fase 4) revisa la
  información.

### Panel del visor: modelos, reglas y asociación

Panel **Requisitos BIM (LOIN)** en el visor 3D. **Solo lee los modelos**:
nunca escribe en sus Property Sets ni en los UDA. Lee los objetos por lotes
de 250, con barra de avance y **Cancelar**, una vez por sesión (botón
"Volver a leer" después de cargar una versión nueva).

- **Modelos**: cada modelo cargado con botones por disciplina (ARQ, EST…):
  se marca a cuál o cuáles pertenece. Se guarda por archivo, así que vale
  también para sus versiones nuevas. Los objetos de un modelo solo se
  comparan con los elementos de sus disciplinas; un modelo sin disciplina no
  se clasifica.
  - **Leer los modelos**: lee todos sus objetos (se ve cuántos tiene cada uno).
  - **Guardar nombres de propiedades**: guarda los nombres reales de grupos
    y propiedades (con cuántos objetos los tienen) para que en el menú del
    proyecto, en la ficha de cada parámetro, se elijan como equivalencias de
    lectura con un clic ("Agregar" o "*.Propiedad" para cualquier grupo).
- **Reglas**: por disciplina y elemento, condiciones combinadas con **Y**
  (todas) u **O** (alguna) sobre **Clase IFC** (sin mayúsculas; un subtipo
  como IfcWallStandardCase cuenta como IfcWall), **Nombre**, **Tipo**,
  **Descripción**, **Nivel** (de las propiedades usuales: Nivel, Nivel de
  referencia, Restricción de base, Level, Building Storey…) o cualquier
  **propiedad** escrita como Grupo.Propiedad o *.Propiedad. Operadores: es,
  no es, contiene, no contiene, empieza por, tiene valor, no tiene valor. Los
  campos y los valores más comunes de los modelos se sugieren al escribir.
  Ejemplo: Losa = Clase IFC es IfcSlab **y** Tipo contiene "LOSA".
  - **Usar la clase IFC del elemento** arma la primera condición.
  - **Probar regla**: cuenta los objetos que toma en los modelos de la
    disciplina, muestra ejemplos de sus tipos, y los **selecciona y pinta**
    con el color de la disciplina. **Quitar resaltado** los devuelve.
  - **Guardar regla** la guarda en el elemento. La regla también se ve y se
    edita en la ficha del elemento, en el menú del proyecto.
  - Las disciplinas sugeridas traen una regla inicial por clase IFC cuando
    la clase no se repite en la disciplina (Piso y Cielo raso son los dos
    IfcCovering: esos quedan sin regla para que se distingan por el tipo).
- **Clasificación**: **Clasificar los modelos** dice, por disciplina y
  elemento, cuántos objetos hay (por regla y a mano), los elementos sin
  ningún objeto (en rojo) y los **sin clasificar**, agrupados por clase y
  tipo con un botón **Seleccionar** por grupo. Si un objeto cumple la regla
  de varios elementos queda en el primero (por el orden de disciplinas y
  elementos) y se avisa cuántos son. Los objetos del árbol del modelo
  (proyecto, sitio, edificio, niveles, aberturas, ejes…) no cuentan como sin
  clasificar, salvo que una regla los pida (como Información del proyecto).
  **Colorear por disciplina** pinta cada objeto con el color de su disciplina
  y los sin clasificar en gris.
- **Asociación manual** (gana sobre las reglas): con objetos seleccionados
  en el visor se elige el elemento y **Asociar**. Se guarda por IFCGUID, así
  que sigue valiendo en la versión nueva del modelo si el objeto sigue ahí.
  **Quitar asociación manual** los devuelve a las reglas. Los objetos sin
  IFCGUID no se pueden asociar ni auditar (se cuentan aparte).

### Auditoría

Revisa, objeto por objeto, que cada parámetro que su elemento exige en la
etapa esté en el modelo, lleno y con un valor que cumpla su regla. **Solo lee
los modelos.** Se hace en dos sitios, con el mismo cálculo y el mismo
historial: la pestaña **Auditorías** del menú del proyecto (con su propio visor
3D) y la pestaña **Auditoría** del panel del visor de Trimble Connect.

En el **panel del visor**:

- Se elige la **etapa** (abre en la primera que pide NDI), las
  **disciplinas** y los **modelos** (con su versión). **Auditar** lee los
  modelos que falten, clasifica los objetos con las reglas y la asociación
  manual, revisa los parámetros exigidos hasta el NDI de la celda de la
  matriz (acumulativo) y pinta el visor.
- **Cálculo**: % = parámetros obligatorios cumplidos ÷ parámetros
  obligatorios exigidos, sumados sobre los objetos. Los opcionales se
  muestran pero no bajan el %. Cada objeto queda **✓ cumple** (100 %),
  **◐ cumple parcial** (desde el umbral del amarillo, 50 % por defecto,
  editable en ⚙) o **✗ no cumple** (por debajo); **? sin clasificar** en
  gris. Los colores van siempre con su ícono y su nombre. Los objetos de
  elementos que no tienen exigencia en esa etapa se cuentan aparte y quedan
  con el color original del modelo.
- **Por qué falla** cada parámetro: **no existe en el objeto**, **sin
  llenar** (vacío o con un valor de relleno como "N/A"), **valor
  incorrecto** (fuera del mínimo y máximo, no cumple el patrón, no está en
  la lista) o **problema de modelado** (cuando el parámetro es de origen
  "Automática", es decir, debería salir del modelo y no salió). En números,
  sí/no y fechas, un valor de relleno que no se puede leer como tal también
  cuenta como sin llenar. Las longitudes del visor vienen en milímetros y se
  pasan a metros; las fechas, a fecha.
- **Resumen**: el % total, cuántos objetos cumplen, parcial, no cumplen y
  sin clasificar; por disciplina (con su color) y por elemento (los de menor
  cumplimiento primero); los **parámetros más incumplidos** y cuántos
  incumplimientos hay por cada motivo.
- **Colorear / Quitar colores** vuelve a pintar o deja el visor como
  estaba. **Seleccionar los que no cumplen** los deja seleccionados en el
  visor para revisarlos o aislarlos.
- **Detalle del objeto**: al seleccionar un objeto en el visor se ve su
  elemento (con la primera imagen de referencia), su % y cada parámetro con
  ✓, ✗ o ◎ (aceptado), el motivo, el valor leído y **dónde se leyó**
  (grupo.propiedad).
- **Excepciones**: en el detalle se marcan los incumplimientos que se
  aceptan, se escribe la justificación (obligatoria) y **Aceptar N
  incumplimiento(s)**; se puede aplicar a todos los objetos seleccionados.
  Cada excepción vale para **un objeto (IFCGUID), un parámetro y una
  etapa**, cuenta como cumplido (◎) y queda con quién y cuándo. Si ya hay
  una vigente igual, no se duplica.
- **Exportar Excel**: hojas Resumen, Detalle por objeto (estado con color,
  % y qué obligatorios faltan y por qué), Más incumplidos y Sin clasificar.
  **Exportar PDF**: el % grande, los recuadros por estado, barras por
  disciplina, la tabla por elemento, los más incumplidos y "Elementos a
  corregir" con su imagen de referencia; páginas numeradas.
- **Guardar auditoría** (con una nota opcional): guarda la fecha, quién, la
  etapa, la **versión de cada modelo**, el umbral y los valores de relleno
  de ese momento, el resumen y el resultado de cada objeto. Se envía por
  partes (para modelos grandes) y solo queda **completa** cuando llegaron
  todas; si se corta, en el historial sale como incompleta. Una auditoría
  completa ya no se puede cambiar.

En el menú del proyecto, pestaña **Auditorías**, hay tres partes:

- **Visor 3D de Auditoría**: el visor de Trimble incrustado a la izquierda (el
  mismo de Presupuesto) y el panel de la auditoría a la derecha; en una ventana
  angosta, el panel pasa debajo.
  - Arriba se eligen la **etapa** y qué se audita ("4 modelos · 5
    disciplinas"; abre con todos los modelos que tienen disciplina).
    **Auditar** abre esos modelos, los lee (con avance y **Cancelar**), los
    revisa y los pinta. Un modelo que no abre se avisa y no detiene a los
    demás. Mientras siga abierto no se vuelve a leer.
  - **Leyenda** sobre el modelo, con el conteo de cada color: Cumple (verde),
    Advertencia (amarillo, el "cumple parcial" de los informes), No cumple
    (rojo), Sin requisito (gris claro: no se le exige información en la etapa
    o su disciplina quedó fuera) y Sin clasificar (gris oscuro: ninguna regla
    lo reconoce). Un clic en un color selecciona esos objetos. **Mostrar no
    requeridos** apagado esconde los del gris claro. La × la deja como un
    botón pequeño.
  - **Panel**: Guardar auditoría, Exportar Excel, PDF y el estado: **En
    progreso** (auditada sin guardar) o **Guardada** con la fecha; el círculo
    de cumplimiento y los contadores de No cumple, Advertencias y Excepciones.
  - **Elemento seleccionado**: al elegir un objeto en el modelo, su imagen de
    referencia, IFCGUID (con botón de copiar), clase IFC, disciplina, nivel
    LOIN y cada parámetro, con lo que falla primero. Un parámetro opcional sin
    llenar es una advertencia y no baja el %. **Excepciones justificadas** y
    **Reglas LOIN** muestran las de ese objeto y por qué se toma como ese
    elemento.
  - **Justificar excepción**: pide la justificación; el objeto se recalcula y
    toma su color nuevo, y la auditoría vuelve a "En progreso".
  - **Solicitar corrección**: responsable (persona o grupo del proyecto), fecha
    límite y qué corregir (con un texto propuesto). Queda **solo en esta
    herramienta** (decisión del dueño, 23-12-2026: ni tareas de Trimble ni
    correos) y se ve al seleccionar el objeto. Vale para un objeto, un
    parámetro y una etapa, una vigente a la vez; **Retirar** la quita para
    pedir otra, sin borrarla.
  - La auditoría sin guardar se conserva al pasar a otra pestaña de la
    extensión; se pierde al cerrar la extensión o al cambiar la etapa, los
    modelos o las disciplinas.
- **Historial**: filtro por etapa, **gráfica de evolución** del % (total y
  una línea por disciplina, con dos auditorías o más de la etapa) y la
  tabla de auditorías (fecha, etapa, disciplinas, modelos con su versión,
  %, ✓ / ◐ / ✗, autor y nota). Al abrir una se ve su resumen, la
  comparación **frente a la anterior de la etapa** (▲ / ▼ puntos por
  disciplina y total) y se exporta a Excel o PDF tal como se guardó.
- **Excepciones justificadas**: vigentes, revocadas o todas, por etapa, con objeto,
  elemento, parámetro, justificación y autor. **Revocar** pide un motivo; la
  excepción no se borra y la siguiente auditoría vuelve a contar ese
  incumplimiento.

### IDS (exportar e importar)

**IDS** (Information Delivery Specification, buildingSMART, versión 1.0) es
el formato estándar para pedir información verificable en un IFC. Las reglas
de escritura se tomaron del esquema y el manual oficiales
([github.com/buildingSMART/IDS](https://github.com/buildingSMART/IDS),
versión v1.0.0) y los tipos de dato de las propiedades estándar, de las
definiciones de IFC 4.3. El archivo se arma y se lee en el navegador: no hay
rutas nuevas ni tablas nuevas.

**Exportar IDS 1.0** (pestaña Matriz LOIN): se eligen la etapa, las
disciplinas y las versiones de IFC de los modelos (IFC2X3 e IFC4 marcadas;
los revisores solo aplican el IDS a modelos de las versiones marcadas). Antes
de descargar se ve cuántas especificaciones y requisitos lleva y qué queda
por fuera.

- Una **especificación por elemento** que pide NDI en esa etapa. Aplica a su
  clase IFC en mayúsculas y, si lo tiene, a su tipo predefinido. El IDS no
  incluye subtipos solo, así que un muro se escribe
  `IFCWALL|IFCWALLSTANDARDCASE|IFCWALLELEMENTEDCASE`. Cada especificación
  puede faltar en un modelo (cada disciplina revisa el suyo), lleva el código
  del elemento, "LOD 300 · NDI-2 · Propósito… · Entrega…" y sus notas de
  modelado como instrucciones.
- **Cada parámetro exigido** hasta el NDI de la celda (acumulativo) es un
  requisito obligatorio u opcional. Se pide donde lo busca primero la
  auditoría (`*.Ancho` = "Ancho" en cualquier grupo, como lo exporta Revit con
  parámetros compartidos; `@Name` como atributo IFC). Con **"Pedir cada
  parámetro en su equivalencia IFC estándar"** se usa la de Pset_, Qto_ o el
  atributo cuando la tiene (`Qto_*BaseQuantities.Width`).
- **Tipo de dato IFC**: se escribe cuando el IDS lo exige (hay un valor que
  revisar o el parámetro es opcional) y en las propiedades estándar, cuyo
  tipo se conoce (FireRating es texto, LoadBearing sí/no, NumberOfRiser un
  conteo). Las fechas van como IFCDATE, o como texto si se incluye IFC2X3,
  que no tiene ese tipo.
- **Reglas**: el rango de un número va en unidades SI. Los metros quedan
  igual y los grados pasan a radianes: 45° se escribe 0.785398163397. Las
  listas van como valores permitidos y los patrones como expresión regular de
  XML Schema, sin `^` ni `$`. La regla propia del elemento gana sobre la del
  catálogo.
- **Lo que un IDS no puede llevar** se lista antes de descargar:
  - el LOD;
  - los valores de relleno ("N/A");
  - un patrón con construcciones que XML Schema no tiene;
  - un rango sobre una propiedad que en IFC es texto, como FireRating.

  Se avisa también qué elementos se quedan fuera (sin clase IFC, o sin
  parámetros de ese NDI). Y se avisa cuándo dos elementos comparten clase sin
  un tipo predefinido que los distinga, porque el IDS les exigiría los
  parámetros de los dos.
- Las listas de un IDS distinguen mayúsculas y tildes; la auditoría de la app
  no.
- Archivo `Requisitos LOIN DD-MM-AAAA - Proyecto - Etapa.ids`. Se probó contra
  el esquema oficial con un validador XML: el catálogo DYCO completo en 52
  elementos (2.808 requisitos) da un IDS válido.

**Importar IDS…** (pestaña Disciplinas y elementos, editores): lee un IDS
del cliente, de otra herramienta o uno exportado aquí. Antes de guardar
muestra, especificación por especificación, a qué elemento va y qué
agrega. **Nada existente cambia sin marcarlo.**

- **Elemento**: se reconoce por su código (identificador del IDS), por su
  nombre ("ARQ · Muro") o por ser el único de su clase y tipo predefinido.
  Si hay varios de la misma clase, queda en "No importar" para que se elija.
  Si ninguno tiene esa clase, se propone **crear uno nuevo** en la
  disciplina elegida. Se crea con su clase, tipo predefinido, notas y una
  regla de asociación por clase.
- **Parámetro**: se busca en el catálogo por dónde se lee (gana la
  equivalencia exacta; una con comodín, como `Qto_*BaseQuantities`, también
  cuenta), luego por su URI y luego por su nombre. Si no está, se propone
  uno nuevo (`IDS-001`…) con:
  - su tipo, deducido del tipo IFC;
  - su unidad, la SI del tipo IFC (los ángulos en grados);
  - su regla, valores permitidos y equivalencia;
  - grupo TDI y NDI elegidos en la ventana (las cantidades Qto_ van a
    TDI-B).

  Solo se crean los parámetros que use una fila marcada, y crearlos requiere
  editar el catálogo del proyecto base.
- **Filas**:
  - **Agrega** (marcada): el elemento no lo exigía. Si el IDS trae una regla
    distinta a la del catálogo, va como regla propia del elemento.
  - **Cambia** (sin marcar): ya lo exige con otra obligación u otra regla;
    se muestra el antes → después.
  - **Igual**: no hace nada.
  - **No se importa**: prohibidos, clasificación, material o "partOf".

  Un límite excluyente (> o <) queda incluido y se avisa.
- **Equivalencias que faltan** (sin marcar): cuando un parámetro se reconoció
  por su nombre o URI, pero el IDS lo lee en otro lugar.
- Volver a importar el mismo archivo no duplica nada: todo sale "Igual".

### Permisos

| Acción | Quién |
|---|---|
| Ver catálogo, disciplinas, elementos, imágenes y plantillas | Cualquier miembro del proyecto |
| Editar disciplinas, subdisciplinas, unidades estructurales, elementos e imágenes, etapas y matriz LOIN, usar plantillas, valores de relleno y umbral; en el visor: disciplinas de los modelos, reglas, asociación manual y nombres de propiedades | Administradores del proyecto y **editores** elegidos en ⚙ Configuración |
| Probar reglas, clasificar y auditar, exportar (Excel, PDF, IDS), ver el historial, las excepciones y las correcciones solicitadas | Cualquier miembro (solo lee) |
| Importar un IDS (los parámetros nuevos además piden editar el catálogo base) | Administradores del proyecto y editores |
| Guardar auditorías, aceptar y revocar excepciones, solicitar y retirar correcciones (y ver para eso la lista de personas del proyecto) | Administradores del proyecto y editores |
| Editar el catálogo, los grupos TDI, los niveles NDI y las plantillas | Administradores y editores del proyecto **base** del catálogo |
| Elegir editores y proyecto base | Administradores del proyecto |

Como en Presupuesto, un proyecto puede usar el catálogo de otro (⚙ → proyecto
base): así se mantiene un solo diccionario de datos para toda la empresa. Las
disciplinas y elementos siguen siendo de cada proyecto.

### Esquema de la base de datos

[`supabase/loin.sql`](supabase/loin.sql) (se puede volver a ejecutar sin
perder datos; probado dos veces seguidas con PGlite). RLS activado sin
políticas: solo el servidor (clave de servicio) lee y escribe.

| Tabla / función | Contenido |
|---|---|
| `loin_config` | Por proyecto: proyecto base, editores, valores de relleno, umbral del amarillo |
| `loin_catalogos` | Por proyecto base: los grupos TDI y los niveles NDI (`ndi_niveles`; vacío = NDI-1 a NDI-3) |
| `loin_parametros` | El catálogo (código único por base, sin importar mayúsculas; NDI del 1 al 9), con versión |
| `loin_disciplinas` | Por proyecto (código único), con versión |
| `loin_subdisciplinas` | Partes de una disciplina (código único dentro de ella; no cambian de disciplina), con versión |
| `loin_unidades` | Unidades estructurales del proyecto (código único), con versión |
| `loin_elementos` | Por proyecto (código único dentro de su disciplina); los parámetros exigidos van en la misma fila (`parametros` jsonb), con versión. `subdisciplina_id` (vacía = ninguna) y `unidades` (jsonb de ids, vacío = todas) |
| `loin_imagenes` | Dónde está cada imagen en el bucket, sus medidas y quién la subió |
| `loin_plantillas` | Por proyecto base; el contenido no cambia después de guardarla |
| `loin_etapas` | Por proyecto (código único): nombre, fecha del hito, orden, activa; con versión |
| `loin_matriz` | Una celda por elemento × etapa (única): LOD, NDI (del 1 al 9), propósitos, actor, nota; con versión. Sin LOD ni NDI = no se exige |
| `loin_guardar_etapa(...)`, `loin_guardar_matriz(proyecto, celdas, usuario)` | Como las demás; la matriz guarda todas las celdas o ninguna y exige que el elemento y la etapa sean del proyecto |
| `loin_elementos.regla` | La regla de asociación del elemento (jsonb: modo y condiciones; vacía = sin regla) |
| `loin_modelos` | Por proyecto y archivo: nombre y disciplinas del modelo |
| `loin_asociaciones` | Por proyecto e IFCGUID (único): archivo y elemento asociado a mano |
| `loin_campos_modelo` | Por proyecto: los nombres de grupos y propiedades leídos de los modelos, cuándo y quién |
| `loin_asociar(proyecto, elemento, objetos, usuario)` | Asocia (o con elemento vacío, quita) varios objetos: todos o ninguno; el elemento debe ser del proyecto |
| `loin_auditorias` | Por proyecto: etapa, nota, quién, cuándo, estado (`guardando` / `completa`), cuántas partes y el resumen (jsonb, con la versión de cada modelo y la configuración usada) |
| `loin_auditoria_resultados` | Las partes de una auditoría (auditoría + número de parte, único): el resultado compacto de cada objeto (IFCGUID, % y los parámetros que fallan con su motivo) |
| `loin_excepciones` | Por proyecto: etapa, IFCGUID, parámetro, elemento, justificación (5 a 1000 caracteres), quién y cuándo; revocada con quién, cuándo y motivo. Una sola vigente por etapa, objeto y parámetro |
| `loin_solicitudes` | Correcciones solicitadas, por proyecto: etapa, IFCGUID, parámetro, elemento, nombre del objeto y del modelo, responsable (jsonb), fecha límite, qué corregir (5 a 1000 caracteres), quién y cuándo; retirada con quién y cuándo. Una sola vigente por etapa, objeto y parámetro |
| `loin_crear_auditoria`, `loin_agregar_resultados`, `loin_cerrar_auditoria` | Crea la auditoría, agrega partes (una parte repetida no se duplica) y la cierra solo si llegaron todas (`auditoria-incompleta`) |
| `loin_crear_excepciones`, `loin_revocar_excepcion` | Crea varias (la etapa debe ser del proyecto) / revoca una con su motivo |
| `loin_crear_solicitud`, `loin_retirar_solicitud` | Solicita una corrección (la etapa debe ser del proyecto) / la retira |
| `loin_auditoria_inmutable()` | Trigger: una auditoría completa no cambia, los resultados no cambian, una excepción solo se puede revocar y una solicitud, retirar |
| `loin_guardar_parametros(base, filas, usuario)` | Guarda varios: todos o ninguno (`version-conflict`, `duplicate-code`) |
| `loin_guardar_disciplina`, `loin_guardar_subdisciplina`, `loin_guardar_unidad`, `loin_guardar_elemento`, `loin_guardar_plantilla` | Crean (versión 0) o cambian si la versión coincide; el elemento debe ser de una disciplina del proyecto, su subdisciplina de esa disciplina y sus unidades del proyecto |
| `loin_sin_borrar()` | Trigger que rechaza borrar parámetros, disciplinas, subdisciplinas, unidades, elementos, plantillas, etapas, celdas de la matriz, auditorías, sus resultados, excepciones y solicitudes |
| Bucket `loin-imagenes` | Privado, 2 MB por archivo, solo PNG / JPG / WebP |

### API

Todas las rutas piden `?projectId=` y el token de Trimble del usuario, y
comprueban que sea miembro del proyecto (`lib/loin/routes.ts`).

| Ruta | Qué hace |
|---|---|
| `GET /api/loin/estado` | Configuración, grupos TDI, niveles NDI y qué puede hacer quien llama |
| `GET /api/loin/conteos` | Los contadores de las pestañas |
| `PUT /api/loin/config` | Editores y base (administradores); valores de relleno y umbral (editores) |
| `GET /api/loin/contactos` | Personas y grupos del proyecto, para elegir editores o quién corrige (administradores y editores) |
| `GET /api/loin/catalogo` | Parámetros y grupos TDI del proyecto base |
| `POST /api/loin/catalogo/parametros` | Crea o cambia parámetros (todos o ninguno) |
| `PUT /api/loin/catalogo/tdi` | Nombres de los grupos TDI |
| `PUT /api/loin/catalogo/ndi` | Niveles NDI del catálogo (no quita uno en uso) |
| `GET/PUT /api/loin/elementos` | Disciplinas, subdisciplinas, unidades, elementos e imágenes (con enlaces firmados) / guarda un elemento |
| `POST /api/loin/elementos/sugeridas` | Agrega las disciplinas sugeridas que falten |
| `PUT /api/loin/disciplinas` | Guarda una disciplina |
| `PUT /api/loin/subdisciplinas` | Guarda una subdisciplina |
| `PUT /api/loin/unidades` | Guarda una unidad estructural |
| `POST /api/loin/imagenes` | Sube una imagen (el cuerpo es la imagen ya reducida) |
| `DELETE /api/loin/imagenes/[id]` | Quita una imagen |
| `GET/POST/PUT /api/loin/plantillas` | Lista, crea desde una disciplina, renombra o desactiva |
| `POST /api/loin/plantillas/aplicar` | Copia una plantilla a este proyecto |
| `PUT /api/loin/etapas` | Guarda una etapa |
| `POST /api/loin/etapas/sugeridas` | Agrega las etapas usuales que falten |
| `GET/POST /api/loin/matriz` | Etapas y celdas / guarda celdas (todas o ninguna) |
| `GET /api/loin/visor` | Disciplinas de los modelos y asociaciones manuales |
| `PUT /api/loin/modelos` | Disciplinas de un modelo |
| `POST /api/loin/asociaciones` | Asocia objetos a un elemento (o los desasocia) |
| `GET/PUT /api/loin/campos-modelo` | Nombres de propiedades leídos de los modelos |
| `GET/POST /api/loin/auditorias` | Lista las auditorías (con su resumen) / crea una (estado `guardando`) |
| `GET/PUT /api/loin/auditorias/[id]` | Una auditoría con sus partes / la cierra (`{ partes }`) |
| `POST /api/loin/auditorias/[id]/resultados` | Agrega partes del resultado (hasta 20 por envío) |
| `GET/POST/PUT /api/loin/excepciones` | Lista / crea (hasta 500 por envío) / revoca con motivo |
| `GET/POST/PUT /api/loin/solicitudes` | Lista las correcciones solicitadas / solicita una / la retira |

Lógica pura con pruebas en `lib/loin/` (`alias.ts`, `reglas.ts`, `ndi.ts`,
`semilla.ts`, `importar.ts`, `plantillas.ts`, `excel.ts`, `matriz.ts`,
`exportarMatriz.ts`, `clasificacion.ts`, `auditoria.ts`,
`vistaAuditoria.ts`, `exportarAuditoria.ts`, `ids.ts`, `importarIds.ts`, `xml.ts`, `arbol.ts`,
`conteos.ts`, `paginas.ts`) y servicio
probado contra `memoryStore()` (`service.test.ts`). La lectura del visor
(`lecturaVisor.ts`) usa los lectores de Gráficos de Modelos.

### Lo que sigue

- **Rediseño de las pantallas** (23-12-2026): hechos el encabezado, el
  catálogo, disciplinas, la matriz y Auditorías con el visor 3D.
- **Prueba en Trimble Connect real** de Auditorías: el visor incrustado con los
  modelos de una obra.
- **ToDos / BCF** para los objetos que no cumplen: opcional y solo con
  confirmación del dueño (para las correcciones eligió dejarlas solo en la
  herramienta).

---

## Realidad aumentada con QR (en construcción)

Objetivo: ver desde el celular un modelo BIM a **escala 1:1**, fijo en el
punto de la obra donde está pegado un QR, y caminar dentro de él con
**corte vertical y horizontal**, **transparencia** y **colorear a mano**.

Como la app de Trimble Connect para celular no carga extensiones propias y la
API del visor no entrega la geometría, la solución tiene dos partes: una
extensión en Trimble Connect (computador) donde se prepara el modelo y se
elige el punto del QR en el visor, y una **página pública** que el celular abre
con el QR (sin iniciar sesión, con vencimiento).

Decisiones del dueño (27-10-2026): solo **Android con Google Chrome** al
inicio (Safari del iPhone no permite este tipo de realidad aumentada desde una
página web); el modelo convertido se guarda en **Supabase** y se elimina solo
según una configuración de uso; el QR abre **sin sesión y con vencimiento**; el
punto de anclaje se **elige en el visor 3D**; colorear es **a mano**, elemento
por elemento (ligado por IFCGUID, nunca en los Property Sets).

Fases: 0 prueba en el celular (hecha) · 1 preparar el modelo (hecha) · 2 punto de anclaje y QR (hecha)
· 3 visor en el celular con calibración (hecha) · 4 cortes, transparencia y colorear (hecha)
· 5 cierre (manifiesto, guía, prueba en obra) (hecha; falta la prueba en obra). Cada fase espera el OK del dueño.

### Fase 0: prueba en el celular (`/ra-prueba`)

Página pública `https://trimble-docs.vercel.app/ra-prueba`: no lee ni guarda
nada. Sirve para confirmar, antes de cargar modelos, que el celular pone un
volumen a escala real fijo en el piso y que no se corre al caminar.

- **Revisión del celular**: Android, navegador, https, WebXR, ARCore
  ("Servicios de Google Play para RA") y si el navegador lee QR por sí mismo.
  Dice en palabras qué hacer si algo falta (abrir en Chrome, instalar ARCore,
  usar un Android en vez del iPhone o del computador). Reglas en
  [`lib/ra/diagnostico.ts`](lib/ra/diagnostico.ts).
- **Lo que va a ver**: vista previa del volumen de **2 × 2 m en planta y 3 m
  de alto** (aristas amarillas, caras azules transparentes, una línea en el
  piso cada metro, cruz naranja en el punto de colocación y flecha naranja en
  el frente).
- **Iniciar realidad aumentada**: abre la cámara; un círculo amarillo sigue el
  piso (solo superficies horizontales, hasta 15° de inclinación: los muros no
  sirven). Al tocar la pantalla el volumen queda con su cruz en ese punto y el
  frente mirando a la persona. Arriba se ve a cuántos metros está uno del
  centro y si está dentro o fuera del volumen; abajo, **Reubicar** y **Salir**.
  Geometría y cuentas en [`lib/ra/volumen.ts`](lib/ra/volumen.ts); la escena
  (three.js) en [`components/ra/escena.ts`](components/ra/escena.ts).

Qué debe reportar quien prueba: marca y modelo del celular, si el volumen
quedó fijo al caminar, cuánto midió con flexómetro un lado de la base (debe dar
2 m) y cuántos centímetros se corrió la cruz al volver a la marca.

### Fase 1: preparar el modelo (visor 3D) y modelos preparados (menú del proyecto)

Cambio frente al plan: la preparación se hace desde el **panel del visor 3D**
y no desde el menú del proyecto. Así se toman los IFC que ya están abiertos
(sin recorrer todas las carpetas) y es el mismo panel donde la fase 2 elegirá
el punto del QR. El menú del proyecto queda para ver y administrar los
modelos preparados.

**Panel del visor «Realidad aumentada»** ([`components/ra/PanelPreparar.tsx`](components/ra/PanelPreparar.tsx)):

1. **Modelos**: lista los IFC abiertos en el visor (todos marcados) y un
   nombre para el celular. **Leer modelos** descarga cada IFC a través del
   servidor (`/api/ra/ifc`, con el token de la persona: Trimble decide si lo
   puede leer) y lo convierte **en el navegador** con web-ifc. Si son varios
   (arquitectura + estructura), quedan en un solo modelo.
2. **Qué se lleva al celular**: niveles y clases IFC con cuántos elementos
   tiene cada uno, para quitar lo que no hace falta en obra. Empiezan sin
   marcar IfcSpace, IfcOpeningElement, IfcVirtualElement e IfcAnnotation.
   Muestra los triángulos que quedan: más de 1 millón avisa que puede ir
   lento; más de 3 millones o un archivo de más de 50 MB no se deja enviar
   ([`lib/ra/limites.ts`](lib/ra/limites.ts)).
3. **Vista previa** (se gira arrastrando) con elementos, triángulos y peso.
   **Guardar para el celular** sube el archivo y confirma que llegó completo.

**Menú del proyecto «Realidad aumentada»** ([`components/ra/RaApp.tsx`](components/ra/RaApp.tsx)):
la tabla de modelos preparados (archivos IFC, elementos, triángulos, tamaño,
quién y cuándo, último uso, **se elimina el**), **Eliminar** (quien lo
preparó o un administrador; pide confirmación) y el historial de eliminados
con el motivo (vencido, a mano, subida sin terminar).

**Eliminación automática** (decisión del dueño): un administrador fija los
días sin uso (30 al inicio, de 1 a 365). Cada modelo tiene su fecha «se
elimina el» = último uso + días; al cambiar los días se recalcula para los ya
preparados. Las subidas que no terminaron se limpian a las 24 horas. La
limpieza corre cada vez que alguien abre la pantalla del proyecto (y en la
fase 3, cuando un celular abre un modelo). Se borra el **archivo**; la fila
queda como «eliminado» para el historial (regla 3: no se borran registros).

**Cómo se guarda el modelo** ([`lib/ra/modelo.ts`](lib/ra/modelo.ts),
[`lib/ra/formato.ts`](lib/ra/formato.ts)):

- Cada elemento conserva **IFCGUID**, clase, nombre, nivel (el del contenedor
  o, si es parte de un ensamble, el del ensamble) y archivo de origen. Cada
  triángulo sabe de qué elemento es (para colorear a mano en la fase 4).
- La geometría se junta en un lote por color (pocas llamadas de dibujo en el
  celular). Medidas en metros aunque el IFC esté en milímetros; eje y hacia
  arriba. Las posiciones van **relativas a un origen en metros enteros**
  cerca del modelo, para no perder milímetros en proyectos georreferenciados.
- Archivo propio «RAQ1» comprimido con gzip, en el bucket privado
  `ra-modelos` de Supabase. El navegador lo sube directo con un **enlace
  firmado de un solo objeto** que entrega el servidor (Vercel no deja pasar
  archivos de más de 4.5 MB por sus funciones); la clave de Supabase nunca
  sale del servidor.
- El motor web-ifc se sirve desde `public/web-ifc/web-ifc.wasm`; una prueba
  verifica que sea el mismo del paquete instalado (si se actualiza web-ifc,
  hay que copiarlo de nuevo).

**Base de datos**: [`supabase/ra.sql`](supabase/ra.sql) (tablas `ra_config`
y `ra_modelos`, bucket `ra-modelos`; RLS sin políticas). API:

| Ruta | Qué hace |
|---|---|
| `GET /api/ra/estado` | Configuración y modelos del proyecto (antes limpia los vencidos) |
| `PUT /api/ra/config` | `{ diasSinUso }` (administradores) |
| `GET /api/ra/ifc?fileId=&versionId=` | El IFC de Trimble Connect, transmitido por el servidor |
| `POST /api/ra/modelos` | Registra el modelo y entrega el enlace firmado de subida |
| `POST /api/ra/modelos/{id}/confirmar` | Revisa que el archivo llegó completo y lo marca listo |
| `DELETE /api/ra/modelos/{id}` | Borra el archivo ahora (la fila queda) |

**Límites conocidos**: la conversión ocupa el navegador; con IFC grandes la
pantalla se queda quieta mientras convierte (si molesta, se pasa a un
proceso aparte). IFC de más de 150 MB pueden no caber en la memoria del
navegador.

### Fase 2: punto de anclaje y QR

El panel del visor tiene dos pestañas: **Preparar** (fase 1) y **Punto QR**
([`components/ra/PanelPunto.tsx`](components/ra/PanelPunto.tsx)):

1. **Modelo preparado**: se elige uno que esté listo. Sus IFC deben estar
   abiertos en el visor (si falta alguno, lo dice).
2. **Elegir el punto en el visor**: activa la herramienta de punto de
   Trimble Connect. **Un solo clic sobre la cara de un muro o columna**, a la
   altura de los ojos (unos 1.40 m), donde irá la **cruz** de la hoja. La hoja
   va **pegada en el muro** (decisión del dueño, 27-10-2026: no se pisa, no se
   ensucia y queda a la vista). Un clic en un piso, techo o cara inclinada se
   rechaza con el motivo (la normal de la cara debe estar a menos de 15° de
   la horizontal). La orientación la da la propia cara del muro: no hace falta
   flecha.
3. **Datos del QR**: nombre del punto, **dónde se pega la hoja** (texto que va
   impreso para quien la pega: «muro del eje 3 entre B y C, cara hacia el
   patio»; se propone el nombre del muro y su nivel) y **hasta qué día abre**
   (30 días al inicio, máximo 365; vale todo ese día, hora de Colombia).
4. **Crear QR**: muestra el QR y **Descargar hoja para imprimir (PDF)**.

**Cómo se pasa el clic del visor al modelo preparado**
([`lib/ra/anclaje.ts`](lib/ra/anclaje.ts)): el visor de Trimble tiene sus
propias coordenadas (puede correr el origen de modelos georreferenciados y
trabajar en metros o milímetros). En vez de suponerlas, se usa el elemento
tocado: su caja en el visor y la del mismo IFCGUID en el modelo preparado dan
la escala y el corrimiento. Si las dos cajas no tienen la misma forma (modelo
girado o cambiado), el punto se rechaza con el motivo. El elemento tocado
debe estar en el modelo preparado (no quitado con los filtros). Se guarda el
**rumbo** de la cara del muro (hacia dónde mira, en el marco del modelo), que
el celular usará para girar el modelo.

**La hoja** ([`lib/ra/hoja.ts`](lib/ra/hoja.ts)), tamaño carta, para pegar
derecha en el muro: título y nombre, el QR (9 cm), la **cruz** naranja del
punto con «ESTE LADO ARRIBA», y los pasos: dónde se pega, las **coordenadas
IFC del punto** (X, Y en planta y la altura Z, en metros, para que topografía
lo marque en el muro), pegarla plana y derecha con la cruz sobre la marca y
fijarla por las cuatro esquinas. Al pie: hasta cuándo abre y el código.

Los dos primeros QR de prueba se crearon con la hoja en el piso (columna
`montaje = 'piso'`): la lista los marca para anularlos y crearlos de nuevo en
un muro, y no ofrece su hoja.

**El QR** lleva `https://trimble-docs.vercel.app/ra/q/<código>`: un código
aleatorio de 128 bits ([`lib/ra/codigo.ts`](lib/ra/codigo.ts)), que no se
puede adivinar. Quien tenga el QR abre el modelo **sin iniciar sesión**
(decisión del dueño) mientras esté activo. Deja de abrir si **vence**, si
**se anula** o si **su modelo se eliminó** (por días sin uso o a mano). Los QR
nunca se borran: se anulan.

**En el celular**, `/ra/q/<código>`
([`components/ra/QrCelular.tsx`](components/ra/QrCelular.tsx)) dice si el QR
abre. Si abre, muestra el nombre del punto, el modelo, cuánto pesa la descarga
y hasta cuándo abre; si no, el motivo (no existe, vencido, anulado, sin
modelo). Sin un código válido no devuelve nada del proyecto. Cada escaneo de
un QR activo se cuenta. La vista en realidad aumentada llega en la fase 3.

**Menú del proyecto**: tabla **Puntos QR** (punto y elemento, modelo, dónde
se pega, abre hasta, estado, escaneos, quién lo creó),
**Hoja PDF** para volver a imprimirla y **Anular** (quien lo creó o un
administrador; pide confirmación).

Base de datos: tabla `ra_puntos` en [`supabase/ra.sql`](supabase/ra.sql)
(re-ejecutable). API nueva:

| Ruta | Qué hace |
|---|---|
| `GET /api/ra/modelos/{id}/archivo` | Enlace de 10 minutos al archivo del modelo (el panel lo lee para ubicar el punto) |
| `POST /api/ra/puntos` | Crea un QR (punto en el muro, rumbo de la cara, dónde se pega, vencimiento) |
| `DELETE /api/ra/puntos/{id}` | Anula el QR (el registro queda) |
| `GET /api/ra/publico/{código}` | **Sin sesión**: estado del QR para el celular; cuenta el escaneo si está activo |

Supuestos de esta fase: cualquier miembro del proyecto crea QR; el código se
guarda tal cual en la base de datos para poder volver a imprimir la hoja.

### Fase 3: el modelo en el celular

**Escanear QR** (`/ra/escanear`, [`components/ra/EscanearQR.tsx`](components/ra/EscanearQR.tsx);
también un botón en `/ra-prueba` y el enlace «Escanear otro QR» en cada página
de QR): abre la cámara trasera con el lector de QR propio de Chrome en Android
y, al leer uno, abre su página. Solo sigue QR de esta aplicación
(`…/ra/q/<código>`); cualquier otro QR muestra un aviso y no lleva a ninguna
parte. Si el navegador no tiene lector propio, dice que use la cámara del
celular (que abre el enlace igual).

**Página del QR** (`/ra/q/<código>`, [`components/ra/VisorCelular.tsx`](components/ra/VisorCelular.tsx)):

1. **Descargar el modelo**: pide a `/api/ra/publico/<código>/modelo` el
   enlace temporal del archivo (15 minutos), el punto y el rumbo del muro, y lo
   descarga con barra de avance. **Abrir el modelo cuenta como uso**: su plazo
   de días sin uso vuelve a empezar (decisión del dueño). Los QR de prueba con
   la hoja en el piso no se abren: piden uno nuevo en un muro.
2. **Revisión del celular** (la misma de la fase 0): si no sirve, dice por qué
   y no deja iniciar.
3. **Ver en realidad aumentada**: abre la cámara. Un círculo amarillo aparece
   solo sobre **muros** (superficies a menos de 15° de la vertical); en el piso
   dice «Eso no es un muro». Se pone el círculo sobre la **cruz de la hoja** y
   se toca la pantalla: el punto tocado y el plano del muro ubican el modelo
   ([`lib/ra/calibracion.ts`](lib/ra/calibracion.ts)): un giro alrededor de la
   vertical, para que la cara del muro del modelo mire hacia donde mira el muro
   real, y un corrimiento, para que el punto del QR caiga sobre la cruz. La
   cámara y el modelo tienen el eje vertical por la gravedad, así que no hace
   falta nivelar nada.
4. Ya ubicado, se camina dentro del modelo; arriba se ve a cuántos metros
   está uno de la hoja. **Recalibrar** oculta el modelo y pide tocar la cruz de
   nuevo (cuando se corre por caminar mucho); **Salir** cierra la cámara.

Límites conocidos: el modelo se dibuja siempre delante de lo real (no lo tapan
muros ni personas); en muros lisos y sin textura el celular tarda más en
reconocer el plano (la hoja impresa ayuda); en recorridos largos el modelo se
puede correr unos centímetros, para eso está Recalibrar.

### Fase 4: cortes, transparencia y colorear

Con el modelo ubicado, abajo de la cámara aparece la barra de herramientas
([`components/ra/HerramientasRA.tsx`](components/ra/HerramientasRA.tsx)); cada
botón abre su panel y queda en amarillo mientras su herramienta está
encendida:

- **Corte horizontal**: corta el modelo a una cota Z (en metros del IFC) con
  un deslizador; empieza a la altura de la cruz del QR (como una planta).
  «Ver lo de arriba» invierte el lado que queda.
- **Corte vertical**: por los **ejes X o Y del modelo** (decisión del dueño):
  se elige el eje y un deslizador mueve el plano entre los extremos del
  modelo, mostrando la cota (X = 1,001.00 m). «Ver el otro lado» invierte.
  Los dos cortes pueden estar a la vez.
- **Transparencia**: de 0 a 90 % para todo el modelo (nunca desaparece del
  todo).
- **Colorear**: se enciende «Colorear el elemento que toque», se elige uno de
  8 colores (o el borrador) y se toca un elemento en la cámara: se pinta todo
  ese elemento. «Quitar todos» devuelve los colores originales. **Los colores
  solo quedan en ese celular mientras está en la pantalla** (decisión del
  dueño): no se guardan y nadie más los ve.
- **Tocar un elemento** (con o sin colorear) muestra su nombre, clase IFC y
  nivel. Lo que un corte oculta no se puede tocar.

Cómo funciona ([`lib/ra/herramientas.ts`](lib/ra/herramientas.ts),
[`components/ra/controlModelo.ts`](components/ra/controlModelo.ts)): los
cortes son planos de recorte que siguen al modelo después de calibrar; la
transparencia baja la opacidad de cada lote; el color va por vértice y cada
elemento ocupa sus propios vértices en el lote, así se pinta exactamente ese
elemento; el toque es un rayo desde el dedo que salta lo que está cortado y
devuelve el elemento por sus triángulos.

### Fase 5: cierre

- **Guía de uso pública** en `https://trimble-docs.vercel.app/ra/guia`
  ([`app/ra/guia/page.tsx`](app/ra/guia/page.tsx)), para leer en el celular o
  imprimir: antes de empezar (instalar, celular compatible), en la oficina
  (preparar el modelo, crear el QR, imprimir la hoja al 100 %), en la obra
  (pegar la hoja sobre la marca de topografía, escanear, ubicar, recalibrar),
  las herramientas, problemas frecuentes y el **protocolo de la prueba en
  obra** con una tabla para anotar: celular, luz, tiempo hasta ubicar, 3
  puntos de control con su distancia a la hoja y la diferencia medida con
  flexómetro, corrimiento tras caminar 10 m y observaciones.
- Enlaces a la guía desde el menú del proyecto, el panel del visor, la página
  del QR en el celular y `/ra-prueba`.
- Manifiestos con la descripción final (QR en muro, cortes, transparencia,
  colores, hoja para imprimir).
- La skill del proyecto tiene la referencia completa de esta extensión
  (`.claude/skills/extensiones-trimble/references/realidad-aumentada.md`):
  decisiones del dueño, marcos de coordenadas y cómo probarla sin celular.

**Pendiente**: hacer la prueba en obra con un Android real y, según la
precisión medida, decidir para qué tareas sirve.

---

## Publicar entre proyectos (proyecto)

Objetivo: publicar un documento o una carpeta de un proyecto en otro proyecto
de Trimble Connect, y que cada versión nueva del proyecto origen llegue sola
al destino, sin subir dos veces el mismo documento al CDE. Piezas: el botón
**Publicar**, la **configuración del proyecto destino** (la carpeta de
recepción, que define su administrador) y la **actividad** (fecha, usuario,
versión y notas de cada publicación).

Trimble Connect no permite compartir carpetas entre proyectos ni avisa cuando
aparece una versión nueva. Por eso la extensión **copia** cada versión: la lee
del origen y la sube con el mismo nombre a la carpeta del destino, donde
Trimble la registra como versión nueva (el número de versión del destino no
tiene que coincidir con el del origen). Para copiar hace falta **un usuario
que pertenezca a los dos proyectos** (por ejemplo, quien publica, invitado
también como usuario en el proyecto que recibe); los demás siguen entrando solo
a su proyecto. La copia la hace el servidor con la sesión de esa persona cuando
abre la extensión, o con su **cuenta conectada** (abajo) cuando cualquiera la
abre.

Decisiones del dueño (28-10-2026): solo **origen → destino** (un cambio hecho
en el destino se muestra y se pregunta, nunca se pisa); la actualización es
**al abrir la extensión**, con un botón "Revisar ahora" (sin revisión
programada por ahora); el administrador del destino define una
**carpeta de recepción fija** por proyecto origen y lo publicado llega ahí sin
aceptarlo. Sobre quién copia: el mismo día se probó entre empresas donde nadie
está en ambos y se hizo la cuenta técnica, pero el dueño decidió al final que
**un solo usuario pertenezca a los dos proyectos** (su dibujo: miembro 1
administra el proyecto que recibe; miembro 2 administra el que publica y es
usuario del que recibe). La cuenta conectada es la de ese usuario.

Fases (todas el 28-10-2026): 0 prueba de copia en Trimble real · copia a mano ·
1 configuración del proyecto destino · 2 Publicar y actividad · 3
actualización al abrir · 4 actividad con filtros y cierre · A cuenta conectada ·
B publicar y copiar con ella · textos con "usuario en ambos proyectos".
Pendiente, si el dueño lo pide: C, la copia automática una vez al día sin que
nadie abra la extensión.

### Cómo se usa

La extensión tiene cinco pestañas y, arriba, la **revisión de las
publicaciones**, que corre sola al abrir.

1. **Recibido en este proyecto** (en el proyecto destino): un administrador
   de Trimble del proyecto define, con "Agregar proyecto origen", **la carpeta
   de recepción** de cada proyecto que publica ahí (el proyecto se elige de la
   lista o se pega su enlace, porque el administrador no tiene que ser miembro
   del origen). "Cambiar carpeta" solo afecta lo que se publique después;
   "Desactivar" no borra nada: lo nuevo espera otra carpeta y lo ya copiado
   sigue actualizándose donde está. Debajo, **Publicado hacia este proyecto**.
2. **Publicar** (en el proyecto origen): se marcan archivos o **carpetas
   completas** (la casilla de la carpeta), se elige el proyecto destino (por
   su nombre), se ve adónde llega ("Llega a: …" o el aviso de que el
   administrador aún no definió la carpeta: se puede publicar igual y queda
   esperando), se escribe una nota y **Publicar**. Debajo, **Publicado desde
   este proyecto**, con "Dejar de actualizar" / "Reanudar" para quien publicó
   o un administrador.
3. **Actividad**: todo lo publicado desde o hacia el proyecto.
4. **Copia a mano**: la copia de una vez (abajo), sin seguimiento.

### Carpetas de recepción (fase 1)

Una por par (proyecto destino, proyecto origen), en `publicar_recepciones`.
Solo un administrador de Trimble del proyecto destino la define (403 a los
demás, en pantalla y en la API); la carpeta se lee con su sesión (no se acepta
una de solo lectura) y se guarda con su ruta ("Laboratorio / Recibidos de
SELVIA"). Nunca se borra: se desactiva. Cada cambio queda en la actividad.

### Publicar (fase 2)

- Para publicar hay que ser miembro del proyecto destino (con la sesión se
  comprueba que se puede abrir) o que el destino espere a este proyecto con su
  carpeta de recepción. El servidor relee en el origen cada archivo o
  carpeta (nombre y ruta nunca vienen del navegador).
- Un **archivo** llega directo a la carpeta de recepción; una **carpeta**
  llega como carpeta con su nombre dentro de la recepción, con sus
  subcarpetas (se crean al copiar, sin repetir las que ya existen).
- Lo ya publicado y activo no se duplica ("ya está publicado en …"); lo
  detenido o retirado se puede publicar otra vez.
- La publicación queda en la actividad con la nota.

### Actualización al abrir (fase 3)

[`lib/publicar/service.ts`](lib/publicar/service.ts) `sincronizar`, que el
navegador corre paso a paso
([`Franja.tsx`](components/publicar/Franja.tsx)) cada vez que
alguien abre la extensión, en el origen o en el destino, y con "Revisar
ahora" (también después de publicar o de definir una carpeta):

1. `plan`: para cada publicación activa de o hacia el proyecto, si la cuenta
   conectada o quien abre es miembro de los dos proyectos (si no, el aviso
   "hace falta un usuario que pertenezca a los dos proyectos"), fija su carpeta en el destino (la de recepción, si ya existe),
   lista lo que hay ahora en el origen (una carpeta, con sus subcarpetas, hasta
   2000 archivos) y deja como tareas los archivos nunca copiados o con una
   versión nueva. Los archivos nuevos de una carpeta publicada se siguen solos.
2. `copiar`, archivo por archivo: toma el archivo (`en_curso_hasta`, para que
   dos personas no lo copien a la vez) y compara con lo que hay en el destino
   con ese nombre:
   - es la última copia hecha o no hay nada: copia la **última versión** (los
     mismos tres caminos de la copia a mano: copia dentro de Trimble, archivo
     con el modelo convertido, solo el archivo). Si el envío del modelo falla,
     repite sin él;
   - es el mismo contenido (huella MD5): solo lo anota;
   - **es otro contenido** (alguien lo cambió en el destino): no lo toca. Queda
     como **"Distinto en el destino"** con la versión vista, quién y cuándo, y
     espera la decisión de una persona (abajo).
3. `confirmar`: una subida por el servidor se registra cuando Trimble la
   confirma (lo pregunta el servidor, no lo cree al navegador).

La revisión mira también el **destino** de lo que ya está "Al día", aunque el
origen no haya cambiado ([`lib/publicar/revision.ts`](lib/publicar/revision.ts)
decide qué hacer con cada archivo):

- si alguien **cambió la copia** en el destino, pasa a "Distinto en el destino";
- si la copia **ya no está** (la borraron, la movieron o le cambiaron el
  nombre), pasa a **"Falta en el destino"**: no se copia sola; la franja y la
  Actividad lo dicen, y alguien con permiso en esa carpeta puede pulsar "Volver
  a copiar". Si el destino no se puede leer, no se dice que falta.

La franja solo dice "Todo al día" cuando no hay avisos, errores, copias que
falten ni archivos por decidir.

### Decidir qué versión conservar

"Resolver" abre las dos versiones lado a lado, como las tiene Trimble en ese
momento (versión, fecha y quién la subió), con dos botones:

- **Reemplazar con versión del origen**: la sube encima como versión nueva; la
  del destino queda en su historial de Trimble.
- **Conservar versión del destino**: no copia nada y queda en la Actividad como
  "Conservado en el destino". Si el origen tiene después una versión nueva, se
  vuelve a preguntar.

**Quién decide no es quien copia**
([`lib/publicar/permiso.ts`](lib/publicar/permiso.ts)): Reemplazar, Conservar y
Volver a copiar se autorizan con la sesión de la persona que pulsa el botón,
que debe pertenecer al proyecto destino y tener acceso completo en la carpeta
del archivo (o administrar ese proyecto). La cuenta conectada solo mueve el
archivo. Sin permiso, los botones están apagados y el servidor responde 403.

Si el archivo **volvió a cambiar** en el destino antes de confirmar, no se
reemplaza: el servidor guarda la versión que hay ahora y responde 409 con las
dos versiones; la pantalla las muestra y se confirma otra vez.

Un archivo o una carpeta que ya no está en el origen queda **"Retirado en el
origen"**: en el destino no se borra nada y deja de actualizarse.

### Usuario en ambos proyectos y cuenta conectada (fases A y B)

[`lib/publicar/cuenta.ts`](lib/publicar/cuenta.ts). Sin cuenta conectada, las
versiones nuevas llegan solo cuando la persona que pertenece a los dos
proyectos abre la extensión. Con su cuenta conectada llegan cuando cualquiera
la abre, en cualquiera de los dos proyectos.

- **Qué necesita esa persona**: ser miembro de los dos proyectos (en el que
  recibe basta como usuario), con **lectura** en lo que se publica y **acceso
  completo** en la carpeta de recepción.
- **Conectarla** (pestaña **Usuario en ambos proyectos**): solo las personas cuyo id de
  Trimble está en la variable `PUBLICAR_ADMINS` de Vercel (la pantalla muestra
  el id de cada quien). "Conectar" da el enlace de inicio de sesión de Trimble
  (la misma app y el mismo `TRIMBLE_CLIENT_SECRET` de Manuales); se entra con
  el usuario que pertenece a los dos proyectos (puede ser el propio) y la dirección `http://localhost/?code=…` a
  la que llega el navegador se pega en la pantalla. La sesión queda cifrada en
  `publicar_cuenta` (nunca en claro) y la renueva sola: al usarla y cada día con
  `/api/publicar/mantener` (Vercel Cron, 11:30 UTC), porque Trimble pide
  renovarla al menos cada 9 días. "Desconectar" la revoca en Trimble y borra la
  fila.
- **Revisar el acceso en este proyecto**: dice si la cuenta es miembro, si puede
  subir en cada carpeta de recepción y si puede leer lo publicado, con lo que
  falta en palabras.
- **Publicar sin ser miembro del destino**: la lista de destinos trae también
  los proyectos cuya carpeta de recepción espera a este proyecto ("te espera
  con su carpeta de recepción"); esa carpeta es el permiso del destino. Sin
  ella, solo se puede publicar en proyectos donde uno es miembro.
- **Quién copia**: la cuenta conectada si es miembro de los dos proyectos; si
  no, la sesión de quien abre la extensión si es miembro de ambos; si no, un
  aviso que dice a quién invitar. La actividad anota "Copiado con la cuenta
  conectada (correo)" y la persona que tenía la extensión abierta.
- El nombre del proyecto origen se lee con la cuenta conectada (o lo pone quien
  publica), así la tabla de recepciones ya no muestra el id.

### Actividad (fase 4)

`publicar_actividad` solo recibe filas (el SQL quita `update` y `delete`).
Cada fila: fecha y hora, usuario (quien publicó, o quien tenía la extensión
abierta cuando se copió), qué pasó (carpeta de recepción, publicado, primera
copia, versión nueva copiada, distinto en el destino, reemplazado, retirado,
detenida, reanudada, error), documento (con su subcarpeta), versión en el
origen → versión en el destino, proyectos y **notas** (la de quien publicó;
en las actualizaciones, "Actualización automática – versión N del origen").
La pestaña filtra por días (en el servidor, días de Colombia), por qué pasó y
por texto (usuario, documento, proyecto o nota; sin importar tildes), con las
1000 más recientes.

### Base de datos

[`supabase/publicar.sql`](supabase/publicar.sql) (re-ejecutable, RLS sin
políticas, solo el servidor): `publicar_recepciones`, `publicar_publicaciones`,
`publicar_archivos` (cada archivo seguido, la última versión copiada en el
origen y en el destino, el estado y la versión vista cuando es distinto) y
`publicar_actividad`. Ningún archivo se guarda en Supabase: viven en Trimble.
Sin `delete` en ninguna tabla.

### Supuestos (la opción más simple)

- Una carpeta publicada sigue sus archivos y subcarpetas nuevos, y llega como
  carpeta con su nombre dentro de la recepción.
- Lo borrado o movido en el origen no se borra en el destino: queda
  "Retirado en el origen". Si alguien borra la copia en el destino, queda
  "Falta en el destino" y no se vuelve a copiar sola.
- Si un archivo se renombra en el origen, en el destino llega con el nombre
  nuevo como otro archivo (el anterior queda).
- Publica cualquier miembro del origen que sea miembro del destino o que el
  destino espere con su carpeta de recepción; si la cuenta (o la persona) no
  puede subir en la carpeta de recepción, Trimble lo rechaza y queda el error.
- Se copia desde la última versión al publicar, no el historial anterior.
- Sin exportar la actividad a Excel (no se pidió).

### Resultado de la prueba de copia (fase 0, 28-10-2026)

Entre los proyectos SELVIA y Laboratorio (misma región), con un modelo
`.rvt` de 90.1 MB: la extensión lee el archivo y escribe en el destino; el
servidor lo pasó por partes en 1.5 s (unos 60 MB/s, así que una copia aguanta
archivos de varios GB); el mismo nombre crea una versión nueva del mismo
archivo; **Trimble rechaza subir encima de una versión que ya no es la última**
(`If-Match`), y eso es lo que evita pisar cambios hechos en el destino; la copia
desde el navegador también funciona (los enlaces de Trimble aceptan CORS); y
llegó el mismo archivo (tamaño y huella MD5 iguales). En el destino el visor
quedó en "Conversión en curso": Trimble convierte otra vez el modelo.

La pantalla de la prueba se reemplazó por la copia a mano (abajo), con las
mejoras que pidió el dueño: nombres de los proyectos, varios archivos a la vez,
sin carpeta nueva en el destino, solo la última versión y menos espera de la
conversión.

### Copiar a otro proyecto (a mano)

Copia la **última versión** de los archivos elegidos a una carpeta de otro
proyecto, con el mismo nombre y sin crear carpetas. Por ahora no queda en la
Actividad ni usa Supabase, no cambia el proyecto abierto y no borra nada.

1. **Los archivos de este proyecto**: se abren las carpetas y se marcan uno o
   varios archivos (pueden ser de carpetas distintas); la lista de elegidos
   queda debajo, con "quitar".
2. **El proyecto destino**: los proyectos donde el usuario es miembro, **por su
   nombre**. `GET /projects/me` no trae los nombres, así que salen de la lista
   de proyectos de cada región (`GET /projects?fullyLoaded=false`); si una
   región falla, ese proyecto se ve con su id.
3. **La carpeta del destino**: se abre una carpeta y se pulsa "Usar esta
   carpeta" (apagado donde solo hay lectura).
4. **Copiar**: archivo por archivo
   ([`lib/publicar/copiar.ts`](lib/publicar/copiar.ts)), primero compara con lo
   que tiene la carpeta del destino con ese nombre:
   - **no está**: se copia como archivo nuevo;
   - **está igual** (misma huella MD5): "Ya está al día", no se copia;
   - **está distinto**: muestra su versión, quién lo modificó y cuándo, y no lo
     toca. Con "Subir la versión de este proyecto como versión nueva" se
     reemplaza, solo si el archivo del destino sigue siendo el que se vio (si
     cambió entretanto, lo dice y hay que revisarlo otra vez).
5. **Menos espera de la conversión de los modelos 3D**: la copia intenta, en
   este orden, (a) que Trimble copie la versión por dentro (`POST /files` con
   `fromFileVersionId`; no pasa por nuestro servidor y debería llevar el modelo
   ya convertido), (b) subir el archivo junto con el modelo ya convertido del
   origen (`downloadurl?format=TRB` y una subida con `contents: [{}, { format:
   "TRB" }]`; si falla el envío del modelo, se repite sin él), (c) subir solo el
   archivo, y Trimble lo convierte. Al final pregunta a Trimble cómo va la
   conversión en el destino (`GET /files/{id}/status`) y lo muestra, con un
   botón para preguntar otra vez. Falta confirmar en Trimble real cuál de las
   tres funciona entre proyectos y si de verdad evita la conversión.
6. Un texto con el resultado de cada archivo para copiar y compartir.

Límites: la ruta de la copia puede trabajar hasta 300 s (`maxDuration`) y cada
envío usa hasta 270 s; Trimble acepta subidas de una sola parte hasta 5 GB.

Rutas, todas con `?projectId=` del proyecto abierto y el token del usuario
([`lib/publicar/routes.ts`](lib/publicar/routes.ts) confirma que es miembro):
`GET /api/publicar/proyectos`, `GET /api/publicar/carpeta?proyecto=&folderId=`
`POST /api/publicar/copia` (copia a mano), `GET|PUT /api/publicar/recepciones`,
`POST /api/publicar/recepciones/desactivar`, `GET /api/publicar/recepcion?destino=`,
`GET|POST /api/publicar/publicaciones`, `POST /api/publicar/publicaciones/estado`,
`POST /api/publicar/sincronizar` (`{ paso: plan | copiar | confirmar | comparar | reemplazar | conservar | recopiar }`),
`GET /api/publicar/actividad?desde=&hasta=`, `GET /api/publicar/destinos`,
`GET /api/publicar/cuenta`, `POST /api/publicar/cuenta/conectar|completar|desconectar`,
`GET /api/publicar/cuenta/revisar` y `GET /api/publicar/mantener` (Cron).

## Flujos documentales (antes «Flujo de aprobación», proyecto)

**Nombre (12-11-2026)**: el dueño la renombró **«Flujos documentales»**, porque
sirve para aprobar, revisar, supervisar, inspeccionar, auditar… (cada paso
lleva el nombre que se le ponga). Cambió lo que se ve: el menú lateral de
Trimble (lo pone la página al abrir, sin reinstalar), el título, el manifiesto
(nombre y descripción, en la lista de extensiones del proyecto), los correos
(franja, botón «Abrir Flujos documentales», pie y remitente por defecto), el
PDF de trazabilidad, la página del enlace vencido y el tipo pedido para las
tareas de Trimble («Flujo documental»; Trimble lo cambia por «Solicitud»). **No
cambió** la dirección `/flujo-aprobacion`, los archivos `manifest-flujo-aprobacion.json`
e ícono, el comando del menú `flujo_aprobacion_open` (el botón de los correos
lo usa), las tablas `aprobacion_*` ni el código «FLUJO-01»: nadie reinstala y
los enlaces ya enviados siguen sirviendo. El nombre está en
`lib/flujo-aprobacion/nombre.ts` (`NOMBRE_EXTENSION`, `TIPO_TAREA`). El nombre
del remitente en Vercel (`FLUJO_CORREO_NOMBRE`), si se puso, lo cambia el dueño.
Las secciones de abajo conservan el nombre de cuando se escribieron.

Objetivo: automatizar la revisión y aprobación de los entregables del proyecto
(modelos `.rvt`, planos `.pdf` y `.dwg`, fotos, documentos, Excel) y su paso
controlado a una carpeta destino, para que en esa carpeta solo haya archivos
aprobados. Pedido el 04-11-2026; el dueño aprobó el plan y las recomendaciones
el mismo día.

Cómo será (lo que sigue es el diseño del 04-11-2026; el 09-11-2026 cambió cómo
se crea un flujo: ver «Archivos elegidos y responsable por paso» más abajo):

- Los **administradores del proyecto en Trimble** definen **flujos**. Cada flujo
  tiene un **título o hito** que los archivos soportan (por ejemplo «Aprobar
  diseño arquitectónico Torre 1»), sus carpetas de revisión (una o más, con sus
  subcarpetas), su carpeta destino y sus pasos: **Realiza** (quien sube) y los
  pasos que se agreguen o quiten (por defecto **Revisa → Aprueba**), con
  personas o grupos de la lista de Trimble, por carpeta o por archivo.
- Estados de un archivo: **Pendiente de revisión**, **Aprobado**, **Rechazado**
  (con motivo obligatorio; vuelve a quien lo realizó) y **Nueva versión
  pendiente de revisión**. Se aprueba la versión que se vio: si llega otra
  mientras se revisa, se avisa.
- Trimble no avisa cuando se sube un archivo: la extensión revisa las carpetas
  **al abrirla** y con **«Revisar ahora»**. La fecha y quién subió cada versión
  salen de Trimble, no de cuándo se detectó.
- Aviso al revisor: bandeja **«Por revisar»** en la extensión y una **tarea
  (ToDo) de Trimble** asignada a él, con el archivo adjunto.
- Al aprobar el último paso, la extensión **copia** la última versión a la
  carpeta destino, con el mismo nombre y con la sesión de quien aprobó: la
  primera vez sale versión 1 y después versión 2, 3… Un archivo del destino que
  no llegó por el flujo se muestra y se pregunta antes de reemplazarlo. Quien
  sube un archivo no lo aprueba (desde el 09-11-2026, salvo que sea la persona
  responsable del paso: ver «Fase B»); en un paso asignado a un grupo basta con
  que apruebe una persona del grupo.
- La extensión **revisa y avisa** sobre los permisos de Trimble de las carpetas
  (por ejemplo, quién puede subir directo a la carpeta destino); no los cambia.
- Trazabilidad por archivo (quién subió, revisó, decidió, comentó y trasladó, y
  cuándo), que nunca se edita ni se borra, exportable a PDF. Fechas DD-MM-AAAA.

Fases: **0** prueba en Trimble real · **1** configuración (flujos con su hito,
carpetas, pasos, personas y grupos) y SQL · **2** detección y registro · **3**
revisión, rechazo y avisos · **4** copia a la carpeta destino · **5**
trazabilidad, PDF y guía.

### Fase 0: prueba en Trimble real

Por ahora la extensión solo muestra la prueba. Con el usuario de quien la abre
(sus permisos de Trimble), en cuatro pasos:

1. **Equipo del proyecto**: lee las personas (administradores, invitados sin
   entrar) y los grupos, y los miembros de cada grupo
   (`GET /projects/{id}/users?groupId=`). Avisa si cada grupo trae a todo el
   proyecto (señal de que Trimble no filtró por grupo) o si el número de
   miembros no coincide con el que dice Trimble.
2. **Archivo a revisar**: lee sus versiones y quién subió cada una (prueba
   `GET /files/fs/{id}/versions` y `GET /files/{id}/versions`) y da el enlace
   directo al visor de Trimble y a su carpeta. La persona dice si el enlace abrió
   el archivo.
3. **Copia a la carpeta destino**: copia la última versión a otra carpeta del
   mismo proyecto con el mismo nombre (primero la copia dentro de Trimble,
   `POST /files` con `fromFileVersionId`; si no, por el servidor, como en
   Publicar). Si la carpeta ya tiene ese archivo, pide confirmación y lo copia
   solo si no cambió desde que se vio: debe llegar como versión nueva. Pregunta a
   Trimble cómo va el visor de la copia.
4. **Tarea (ToDo)**: crea una tarea «Prueba Flujo de aprobación: revisar …»
   asignada a una persona o a un grupo, con el enlace en la descripción. Como el
   formato de `POST /todos` no está publicado, prueba `label` o `title` y
   `assignees` como `[{ id, type: USER | GROUP }]` o `[id]` hasta que Trimble
   acepte uno; luego adjunta el archivo (`POST /todos/{id}/attachments`) y lee
   la tarea para confirmar a quién quedó asignada. La persona dice si la ve en
   ToDo y si le llegó el correo.

Al final arma un resumen para copiar y pegar. No guarda nada en Supabase ni
borra nada: deja la copia en la carpeta elegida y la tarea de prueba, que se
pueden borrar a mano.

Resultado en el proyecto Laboratorio (04-11-2026): las versiones salen de
`GET /files/{id}/versions` con quién subió cada una; el enlace directo abre el
archivo; la copia dentro de Trimble funciona en el mismo proyecto (un modelo en
versión 12 llegó como versión 1 y el visor lo mostró sin «Conversión en
curso»); la tarea se crea con `label` y `assignees: [{ id, type: "USER" }]`,
aparece en ToDo y Trimble le manda el correo a la persona. Adjuntar el archivo a
la tarea no funcionó (Trimble respondió `INVALID_JSON`): el enlace va en la
descripción. Falta probar una tarea para un grupo (Laboratorio no tiene grupos)
y una segunda copia del mismo archivo (debe llegar como versión 2).

Código: [`lib/flujo-aprobacion/prueba.ts`](lib/flujo-aprobacion/prueba.ts)
(pasos, con pruebas en `prueba.test.ts` sobre la nube falsa de Publicar),
[`lib/flujo-aprobacion/routes.ts`](lib/flujo-aprobacion/routes.ts),
[`components/flujo-aprobacion/PruebaFase0.tsx`](components/flujo-aprobacion/PruebaFase0.tsx).
Reutiliza la copia de Publicar (`copiarUltimaVersion`) y su explorador de
carpetas. Rutas, con `?projectId=` y el token del usuario:
`GET /api/flujo-aprobacion/carpeta?folderId=` y `POST /api/flujo-aprobacion/prueba`
(`{ paso: equipo | archivo | copiar | estado-subida | estado-visor | tarea }`).
La prueba sigue en el menú **⋮ → Prueba de conexión con Trimble…** para lo pendiente.

### Fase 1: configuración de los flujos

Antes de usarla hay que ejecutar **`supabase/flujo-aprobacion.sql`** en el SQL
Editor de Supabase (se puede ejecutar varias veces sin perder datos).

**Flujos** (solo los administradores del proyecto en Trimble crean y cambian;
los demás ven; desde el 06-11-2026 todo esto está en la pantalla única, ver
más abajo):

- **+ Nuevo flujo** / **Editar**: el **título o hito** (obligatorio, no se
  repite en el proyecto aunque cambien tildes o mayúsculas), las **carpetas de
  revisión** (se abren en el explorador y se marcan con «Usar esta carpeta»;
  hasta 20, con sus subcarpetas), la **carpeta destino** y los **pasos**:
  «Realiza» siempre va primero y después de 1 a 5 pasos con **+ Adicionar
  paso**, **− quitar**, ↑ ↓ y su nombre (por defecto Revisa → Aprueba). Al
  aprobar el último paso el archivo pasa a la carpeta destino (fase 4).
- **Quién hace qué**: se marcan carpetas o archivos (varios a la vez, dentro de
  las carpetas de revisión), se elige una persona o un grupo de la lista de
  Trimble y su papel: **Realiza** (sube y corrige), cada paso, o **Consulta**
  (solo ve). La asignación de un archivo manda sobre la de su carpeta, y la
  carpeta más cercana sobre las de arriba. Avisa los pasos que no tienen a
  nadie en una carpeta de revisión completa (ahí solo los administradores
  podrán actuar). «Quitar» deja la asignación inactiva, no la borra.
- **Permisos en Trimble**: lee los permisos de la carpeta destino y de las de
  revisión y avisa, **sin cambiarlos**: quién más puede subir directo al
  destino sin pasar por el flujo (incluido «todos los miembros»), quién
  aprueba pero no tiene acceso completo al destino (la copia con su usuario
  fallaría), y quién está asignado en una carpeta de revisión sin acceso, o
  realiza con solo lectura. Muestra además quién tiene qué en cada carpeta.
- **Desactivar** (con confirmación): el flujo deja de revisar archivos nuevos;
  no se borra y se puede **Activar** otra vez si nadie tomó sus carpetas.

Reglas (aprobadas por el dueño el 04-11-2026), en el servidor y, las que
pueden, también en la base de datos:

1. Una carpeta solo puede estar en **un flujo activo**; en carpetas anidadas
   manda el flujo de la más cercana (lo vigila además un *trigger* con bloqueo
   por proyecto).
2. Una carpeta destino y una de revisión **nunca una dentro de la otra** (lo
   aprobado se volvería a revisar), en el mismo flujo o entre flujos.
3. De 1 a **5 pasos** después de «Realiza», con nombres distintos.
4. Si cambia un flujo, los archivos que ya estén en trámite seguirán con el
   flujo con el que empezaron (se aplica desde la fase 2, cuando haya archivos).
5. El **hito no se repite** en el proyecto (índice único).

Quitar un paso o una carpeta que tiene asignaciones pide confirmación («Con
este cambio quedan sin uso N asignaciones…») y luego las desactiva. Si otra
persona guardó el flujo antes, el guardado se rechaza (409) y lo escrito sigue
en pantalla. Las rutas de carpetas y archivos, sus carpetas de arriba y los
nombres de personas y grupos se leen siempre de Trimble, nunca del navegador.

**Historial**: quién creó, cambió, activó o desactivó cada flujo y quién
asignó o quitó papeles, con fecha DD-MM-AAAA. Solo se agregan filas.

Base de datos (`supabase/flujo-aprobacion.sql`, RLS sin políticas, sin
`delete`): `aprobacion_flujos` (hito, pasos, carpetas y destino en jsonb con
sus carpetas de arriba, `version` para el guardado optimista),
`aprobacion_asignaciones` (objetivo, papel, persona o grupo, `activa`; única
mientras está activa) y `aprobacion_historial` (solo inserción).

Código: reglas puras en [`lib/flujo-aprobacion/flujos.ts`](lib/flujo-aprobacion/flujos.ts)
(conflictos, flujo de un archivo, responsables por cercanía, cobertura) y
[`permisos.ts`](lib/flujo-aprobacion/permisos.ts); servicio en
[`service.ts`](lib/flujo-aprobacion/service.ts); `store.ts` (Supabase y en
memoria); pantallas en `components/flujo-aprobacion/` (`EditorFlujo`,
`Asignaciones`, `Permisos`, `Historial`). Rutas:
`GET|POST /api/flujo-aprobacion/flujos`, `POST /api/flujo-aprobacion/flujos/estado`,
`GET /api/flujo-aprobacion/equipo`, `POST /api/flujo-aprobacion/asignaciones`,
`POST /api/flujo-aprobacion/asignaciones/quitar`,
`GET /api/flujo-aprobacion/permisos?flujoId=` y `GET /api/flujo-aprobacion/historial?flujoId=`.

### Fase 2: detección y registro de archivos

Hay que volver a ejecutar **`supabase/flujo-aprobacion.sql`** (agrega la tabla
de archivos y columnas nuevas; no se pierde nada).

Trimble no avisa cuando se sube un archivo. Por eso, **al abrir la extensión**
se revisan las carpetas de revisión de cada flujo activo (un flujo detrás de
otro) y con **«Revisar ahora»** se repite. La revisión la hace el servidor con
la sesión de quien abre la extensión, así que ve lo que Trimble le deja ver.
Un aviso arriba dice qué encontró («3 archivos nuevos, 1 versión nueva»).

- Un archivo nuevo queda **Pendiente de revisión** con su versión, quién la
  subió y cuándo **según Trimble** (no cuándo se detectó), su tipo y su ruta,
  y una **copia de los pasos** del flujo: si después cambian los pasos del
  flujo, los archivos en trámite siguen con los suyos (regla 4).
- **Versión nueva mientras espera**: se revisa la última desde el primer paso
  y queda en el historial («Subió la versión 6 mientras la versión 5 esperaba
  revisión…»). **Después de aprobado o rechazado** (fase 3) queda como **Nueva
  versión pendiente de revisión**, con los pasos actuales del flujo.
- Las subcarpetas entran al flujo de su carpeta; una subcarpeta que es carpeta
  de revisión de otro flujo se deja a ese flujo (manda el más cercano).
- Un archivo registrado que ya no aparece se marca **Retirado** solo si la
  revisión fue **completa** (se leyeron todas las carpetas a tiempo), la hizo
  un **administrador** (que ve todas las carpetas) y Trimble confirma que ya no
  está o que se movió fuera del flujo. Nunca se borra; si vuelve, recupera su
  estado. Renombrar o mover dentro del flujo solo actualiza la ruta.
- Dos personas no revisan el mismo flujo a la vez (la segunda espera, unos
  minutos como mucho). Cada revisión tiene un tope de 50 s, 1500 carpetas y
  5000 archivos; si no alcanza, lo dice y no retira nada.

Listas de archivos (hoy dentro del panel de cada flujo, ver «Una sola
pantalla»):

- **Por revisar (N)**: los archivos que esperan el paso de la persona (por
  ella o por su grupo; manda la asignación más cercana al archivo). **A quien
  subió una versión no le toca revisarla.** El administrador puede «Ver todos
  los pendientes». Aprobar y rechazar llegan en la fase 3.
- **Mis archivos**: los que tienen su última versión subida por la persona y en
  qué van.
- **Archivos**: todos, con filtros por flujo, estado y texto.

Cada archivo muestra flujo (hito), estado y versión, el paso que espera y
quién lo tiene, quién subió y cuándo, un enlace que lo abre en Trimble en la
versión en revisión, y su **historial**. El historial general (pestaña
Historial) incluye ya lo que se sube, ordenado por la fecha de Trimble.

Código: [`lib/flujo-aprobacion/registro.ts`](lib/flujo-aprobacion/registro.ts)
(plan de registro, estados, a quién le toca),
[`recorrido.ts`](lib/flujo-aprobacion/recorrido.ts) (recorrido de carpetas con
tope), [`revision.ts`](lib/flujo-aprobacion/revision.ts) (servicio);
pantallas `RevisionCarpetas` y `Archivos`. Tabla `aprobacion_archivos` (uno por
archivo de Trimble, sin borrado) y columnas nuevas en `aprobacion_flujos`
(`revisando_hasta`, `revisado`, `revisado_por`) y en `aprobacion_historial`
(`archivo_id`, `file_id`, `version`, `ocurrido`). Rutas:
`POST /api/flujo-aprobacion/revisar` (`{ flujoId }`) y
`GET /api/flujo-aprobacion/archivos`; el historial acepta `?archivoId=`.

### Fase 3: aprobar, rechazar y avisos

Hay que volver a ejecutar **`supabase/flujo-aprobacion.sql`** (agrega la
columna de firmas).

En **Por revisar**, cada archivo tiene **Decidir**: dice qué versión y qué paso
se deciden, con el enlace para abrirla en Trimble, un cuadro de texto y dos
botones.

- **Aprobar «paso»** (comentario opcional): el archivo pasa al paso siguiente;
  si era el último, queda **Aprobado** y esa versión queda como la aprobada (la
  copia a la carpeta destino llega en la fase 4).
- **Rechazar** (el **motivo es obligatorio**): queda **Rechazado**; quien subió
  la versión ve el motivo en «Mis archivos», la corrige y sube la versión nueva
  con el mismo nombre en la misma carpeta. Al registrarla queda como **Nueva
  versión pendiente** y empieza otra vez desde el primer paso.

Reglas:

- Decide quien tiene el paso, o **cualquier persona del grupo** que lo tiene
  (basta con una), o un **administrador** del proyecto (queda anotado «como
  administrador»).
- **Quien subió una versión nunca la aprueba ni la rechaza**, aunque sea
  administrador.
- Se decide sobre **la versión que se vio**: si llegó otra al registro, o ya
  hay una más nueva en Trimble, se rechaza la decisión y se pide revisar la
  nueva. Si dos personas deciden a la vez, la segunda recibe «otra persona
  decidió…» y no cambia nada.
- Cada decisión queda como **firma** del archivo (paso, quién, fecha, versión,
  comentario o motivo) y en el historial. Una versión nueva empieza sin firmas;
  las anteriores siguen en el historial.

**Avisos (tareas de Trimble)**: con el formato que confirmó la prueba de la
fase 0 (Trimble manda el correo a la persona).

- Al registrar archivos o versiones nuevas: **una tarea** por grupo de archivos
  que esperan a las mismas personas en el mismo paso («Revisar 3 archivos
  (Revisa) — Aprobar diseño Torre 1»), con el enlace de cada uno (hasta 15; el
  resto se cuenta).
- Al aprobar un paso: una tarea a quien tiene el siguiente.
- Al rechazar: una tarea a **quien subió** la versión, con el motivo y dónde
  subir la corrección.
- Si Trimble no acepta una tarea para un grupo, se manda a cada miembro. Un
  aviso que falla nunca frena el registro ni la decisión: queda en el historial
  («Aviso no enviado»). Adjuntar el archivo a la tarea no funcionó en la prueba:
  el enlace va en la descripción. Las tareas no se cierran solas: cada persona
  las marca como hechas en Trimble.

Código: [`lib/flujo-aprobacion/decision.ts`](lib/flujo-aprobacion/decision.ts)
(quién decide y qué cambia), [`avisos.ts`](lib/flujo-aprobacion/avisos.ts)
(armar y enviar las tareas), [`decisiones.ts`](lib/flujo-aprobacion/decisiones.ts)
(servicio). Columna `aprobacion_archivos.firmas`. Rutas:
`POST /api/flujo-aprobacion/aprobar` y `POST /api/flujo-aprobacion/rechazar`
(`{ archivoId, versionId, texto }`).

### Fase 4: copia a la carpeta destino

Hay que volver a ejecutar **`supabase/flujo-aprobacion.sql`** (agrega la
columna del traslado).

**Al aprobar el último paso**, la extensión copia enseguida la **versión
aprobada** a la carpeta destino del flujo, con el mismo nombre y con la sesión
de quien aprobó:

- Si el destino no tiene ese archivo, Trimble lo copia por dentro (como en la
  prueba de la fase 0: llega como **versión 1** y sin volver a convertir el
  modelo). Si esa copia no se puede, se sube por el servidor.
- Si el destino tiene la **última copia que hizo el flujo**, la nueva llega
  encima como **versión 2, 3…** del mismo archivo (una subida que Trimble solo
  acepta si esa sigue siendo la última versión: así se comprobó en la prueba
  real de Publicar).
- Si el destino tiene un archivo con ese nombre **que no llegó por el flujo**
  (o alguien lo cambió después de la última copia), **no se reemplaza**: el
  archivo muestra «En destino hay otro archivo con ese nombre», con su versión,
  quién y cuándo, y el aprobador o un administrador decide **«Reemplazar en el
  destino»** (la aprobada queda encima como versión nueva; la otra sigue en el
  historial de versiones de Trimble; nada se borra).
- Las **subcarpetas** entre la carpeta de revisión y el archivo se crean
  dentro del destino (Arquitectura / Torre 1 / plano.pdf → Aprobados / Torre 1
  / plano.pdf).
- Se copia **la versión aprobada**, aunque después haya llegado otra que espera
  revisión.

Cuando la copia va por el servidor, Trimble tarda un momento en confirmarla:
la pantalla pregunta sola cada pocos segundos («Copia al destino en curso…» →
«En destino: versión 2»). Si algo falla (por ejemplo, quien aprobó no puede
escribir en la carpeta destino), el archivo dice por qué y **«Trasladar otra
vez»**. Solo **quien aprobó el último paso o un administrador** trasladan,
reintentan o reemplazan (si ya empezó la revisión de una versión nueva, solo un
administrador). Dos personas no copian el mismo archivo a la vez. El historial
dice **quién copió, cuándo y qué versión**, y en qué versión quedó en el
destino.

Código: [`lib/flujo-aprobacion/traslado.ts`](lib/flujo-aprobacion/traslado.ts)
(reglas: subcarpetas, quién traslada, qué hay en el destino) y
[`trasladar.ts`](lib/flujo-aprobacion/trasladar.ts) (copiar, confirmar,
reemplazar), con la copia de Publicar (`copiarUltimaVersion`, que ganó dos
opciones: solo subida y versión fija). Columnas `aprobacion_archivos.traslado`
(jsonb) y `traslado_hasta` (candado). Ruta:
`POST /api/flujo-aprobacion/trasladar` (`{ archivoId, paso: trasladar |
confirmar | reemplazar, siVersion }`); `aprobar` puede trabajar hasta 300 s.

### Fase 5: trazabilidad y PDF

**Trazabilidad** (cualquier miembro del proyecto): por cada archivo, un
resumen (flujo, ubicación, estado y versiones, última subida, última decisión,
traslado) y **todos sus movimientos en orden**: quién subió cada versión y
cuándo (fecha de Trimble), quién revisó, la decisión y su fecha, los
comentarios y motivos, los avisos enviados, y quién lo copió a la carpeta
destino y cuándo. Sale del historial, que nunca se edita ni se borra.

- Filtros: flujo (hito), estado, **desde / hasta** (días de Colombia; con
  fechas salen solo los archivos con movimientos en esos días, y solo esos
  movimientos) y texto (nombre o carpeta).
- **Exportar PDF**: todo lo que se ve con los filtros. **PDF de este archivo**:
  solo uno. Carta horizontal, con el proyecto, los filtros, quién lo generó y
  cuándo, y «Página n de m». Se arma en el navegador (jsPDF, como en Compras).

Código: [`lib/flujo-aprobacion/trazabilidad.ts`](lib/flujo-aprobacion/trazabilidad.ts)
(armar y filtrar; también da los nombres de las acciones al historial),
[`pdfTrazabilidad.ts`](lib/flujo-aprobacion/pdfTrazabilidad.ts),
pantalla `Trazabilidad`. Ruta: `GET /api/flujo-aprobacion/trazabilidad`
(`?flujoId=&estado=&desde=AAAA-MM-DD&hasta=&texto=` o `?archivoId=`).

### Una sola pantalla (ajuste del 06-11-2026)

Pedido por el dueño con la pantalla de paquetes de Trimble como referencia:
**todo en una sola pantalla, sin pestañas**, y al dar clic en la fila de un
flujo aparecen sus detalles. Hay que volver a ejecutar
**`supabase/flujo-aprobacion.sql`** (agrega la fecha de vencimiento, las notas
y la tabla de comentarios; no se pierde nada).

**Arriba**: el título, **Buscar flujo**, el aviso **«Tienes N archivos por
revisar»** (un clic deja solo los flujos donde la persona tiene algo por
revisar), **Nuevo** (desde el 09-11-2026, cualquier miembro) y **⋮** con **Exportar trazabilidad
(todos los flujos)…** y **Prueba de conexión con Trimble…** (se abren en una
ventana encima). Debajo sigue la revisión de carpetas (**Revisar ahora**).

**La lista de flujos**, una fila por flujo: **Nombre** (el hito),
**Archivos**, **Por revisar** (los que esperan a quien mira), **Fecha de
vencimiento** (en rojo si ya pasó y quedan archivos esperando decisión),
**Responsables** (quién revisa y aprueba) y **Estado** (desde el 09-11-2026, el
estado del documento: Por revisar, Por aprobar, Aprobado o Rechazado; ver
«Estado del documento y flujo cerrado»). Filtros: Propietario (quién lo creó),
Usuarios, Grupos, Estado, Fecha de vencimiento (vencidos, próximos 7 días, sin
fecha) y «Tengo por revisar». Los activos van primero. El **⋮** de cada fila
tiene Ver detalles, PDF de trazabilidad, Editar, Activar y Desactivar… (las
tres últimas solo mientras el flujo no tenga decisiones).

**El panel de la derecha** (al dar clic en una fila; en pantallas angostas se
abre encima de la lista), con el hito, **⬇** (PDF de la trazabilidad de ese
flujo), la **papelera** (desactivar, con confirmación; nada se borra) y **⋮**
(Editar, Revisar permisos de Trimble, Activar, Desactivar…). Bloques que se
abren y cierran:

- **Detalles**: estado, vencimiento, pasos y su responsable, cuántos archivos
  tiene y cuántos esperan, notas, quién lo creó y modificó, y la última
  revisión de los archivos (la carpeta destino solo en los flujos de antes del
  09-11-2026).
- **Archivos** del flujo, con **Me toca (N)**, **Todos** y **Subidos por mí**,
  filtro por estado y buscador. Desde aquí se **decide** (aprobar o rechazar)
  y se ve el historial y el traslado de cada archivo, como antes.
- **Permisos de Trimble** (para quien creó el flujo y los administradores).
  El bloque «Quién hace qué» se quitó el 09-11-2026.
- **Historial** del flujo (las últimas 15 entradas y «Ver las N entradas»).
- **Comentarios** del flujo: cualquier miembro del proyecto escribe (Enter
  envía, Mayús+Enter salta de línea); salen con nombre y fecha y **no se
  editan ni se borran**.

**Nuevo** y **Editar** abren el formulario del flujo (desde el 10-11-2026 en un
cuadro flotante, ver «Cuadro flotante para crear y editar»), con dos campos:
**Fecha de vencimiento** (opcional) y **Descripción** (antes «Notas», hasta 2000
caracteres). El historial anota «Vencimiento: … (antes …)» y «Cambió la
descripción».

Código: [`lib/flujo-aprobacion/lista.ts`](lib/flujo-aprobacion/lista.ts) (filas,
vencido, responsables y filtros, con pruebas en `lista.test.ts`); pantallas
`FlujoAprobacionApp`, `ListaFlujos`, `PanelFlujo`, `Archivos`, `Historial`,
`Comentarios`, `MenuPuntos` y `descargas.ts`. Columnas
`aprobacion_flujos.vence` (fecha) y `notas`, y tabla `aprobacion_comentarios`
(solo inserción). Ruta: `GET|POST /api/flujo-aprobacion/comentarios`
(`?flujoId=` / `{ flujoId, texto }`).

### Archivos elegidos y responsable por paso (ajuste del 09-11-2026)

Pedido por el dueño: (1) solo quien crea el flujo define qué archivos lleva,
con selección múltiple; (2) quien crea el flujo **no** pone carpeta destino:
pone los pasos y un **responsable** en cada uno; (3) el responsable decide qué
hacer con lo aprobado, por ejemplo ponerlo en una carpeta donde tenga permiso.
Aceptó las recomendaciones del plan, en dos fases hechas el 09-11-2026: **fase
A** (crear el flujo, abajo) y **fase B** (el responsable decide dónde poner lo
aprobado, en la sección siguiente). Hay que volver a ejecutar
**`supabase/flujo-aprobacion.sql`** (la fase B no cambia la base de datos).

- **Cualquier miembro del proyecto** crea un flujo con **Nuevo**. Lo cambian
  (archivos, pasos, responsables, activar o desactivar, revisar permisos)
  **quien lo creó y los administradores** del proyecto en Trimble, hasta que
  todos sus archivos quedan aprobados (desde el 19-11-2026; antes, hasta su
  primera decisión; ver «Cierre con la última decisión, sin tareas de Trimble
  y descripción resaltada»).
- **Archivos del flujo**: en el explorador del formulario cada archivo tiene su
  casilla; se marcan varios, de distintas carpetas, y «Marcar todos» marca los
  de la carpeta abierta (hasta 100 por flujo). Los marcados salen arriba con ✕
  para quitarlos. Ya no hay carpetas de revisión: **un archivo nuevo que se
  suba no entra solo** (se agrega editando el flujo); las **versiones nuevas**
  de los archivos elegidos sí, aunque el archivo se mueva de carpeta.
- **Pasos y responsables**: cada paso lleva un **Responsable** (persona o grupo
  de Trimble; en un grupo basta con que decida una persona). No se guarda un
  paso sin responsable. Cambiar el responsable alcanza también a los archivos
  que ya esperan ese paso. El responsable del último paso aprueba.
- **Al guardar**, los archivos marcados quedan registrados en el momento
  (Pendiente) y el responsable del primer paso recibe la tarea de Trimble. Un
  archivo que se quita del flujo queda **Retirado** (no se borra nada, queda en
  el historial).
- Al principio un archivo solo podía estar en un flujo activo; desde el
  19-11-2026 puede estar en varios (ver «Un archivo en varios flujos activos»).
- Se quitaron el bloque **«Quién hace qué»** y los papeles **Realiza** y
  **Consulta** como asignaciones: quien sube cada versión es quien la corrige
  si la rechazan, y todos en el proyecto ven los flujos.
- **Revisar permisos de Trimble** lee las carpetas donde están los archivos del
  flujo y avisa si un responsable no aparece con acceso (no podría abrirlos) o
  si un paso no tiene responsable.
- **Flujos de antes del 09-11-2026**: el SQL convierte sus archivos registrados
  en sus archivos elegidos; sus pasos quedan **sin responsable** hasta que un
  administrador los edite y lo elija; si tenían carpeta destino, lo aprobado se
  sigue copiando ahí. Lo que tenían en «Quién hace qué» queda en el historial.

Código: [`lib/flujo-aprobacion/flujos.ts`](lib/flujo-aprobacion/flujos.ts)
(reglas: archivos, responsables, `conflictosArchivos`, `puedeCambiar`),
[`recorrido.ts`](lib/flujo-aprobacion/recorrido.ts) (`leerArchivos`: una consulta
por carpeta donde se vio cada archivo; el que se movió se busca solo; 404 =
borrado), `registro.ts` (`responsablesArchivo` desde el paso), `revision.ts`,
`service.ts` (`guardarFlujo` registra al guardar), `permisos.ts`; pantallas
`EditorFlujo` y `PanelFlujo`; el explorador de Publicar ganó «Marcar todos».
Columnas `aprobacion_flujos.archivos` (jsonb) y `creado_por_id`; `destino` ya
puede quedar vacío; *trigger* `aprobacion_revisar_archivos`
(`archivo-en-otro-flujo`). Se borraron las rutas `/api/flujo-aprobacion/asignaciones`
(la tabla `aprobacion_asignaciones` se conserva).

### Fase B: el responsable decide dónde poner lo aprobado (09-11-2026)

Al aprobar el **último paso** de un flujo sin carpeta destino, el panel
**Decidir** pregunta **«¿Qué hacer con la versión aprobada?»**:

- **Dejarla donde está**: el archivo queda **Aprobado** y no se copia.
- **Ponerla también en una carpeta**: se abre el explorador; la persona abre
  la carpeta y pulsa «Usar esta carpeta», y el botón pasa a **«Aprobar y poner
  en «carpeta»»**. Se copia la versión aprobada con el mismo nombre (el
  original sigue donde está).

Reglas (las revisa el servidor **antes** de aprobar; si una falla, no se
decide nada):

- La carpeta debe ser del proyecto y **no de solo lectura** para quien aprueba
  en Trimble («previamente debe tener acceso o autorización del sistema»): el
  explorador no deja usar una carpeta de solo lectura y el servidor lo vuelve a
  revisar con lo que dice Trimble; además Trimble rechaza la copia si no hay
  permiso (queda el error y se puede reintentar).
- **No** puede ser la carpeta donde está el archivo, ni una carpeta donde un
  archivo con el mismo nombre va por un flujo activo: la copia sería una
  versión nueva de ese archivo y volvería a revisión.
- Si en la carpeta ya está la copia que el flujo puso antes, la versión nueva
  queda **encima como versión 2, 3…** (mismo archivo). Si hay un archivo con ese
  nombre que no llegó por el flujo, se muestra y se pregunta antes de
  reemplazarlo («Reemplazar ahí», regla 2).
- Para la siguiente versión aprobada se **propone la misma carpeta** de la vez
  anterior (se puede cambiar o dejar donde está).
- Quien decide es el **responsable del último paso** (desde el 11-11-2026, un
  administrador ya no decide por él; ver «Decidir solo el responsable del paso»).

**El responsable decide aunque haya subido esa versión** (ajuste del
09-11-2026: en «aprobar torre 2» el responsable de «Aprueba» había subido el
archivo y no le salía «Decidir», por la regla «quien sube no aprueba su
propio archivo»; el dueño pidió que le salga). Ahora:

- La **persona nombrada como responsable** de un paso ve el archivo en «Me
  toca» y el botón **Decidir** aunque ella haya subido esa versión. El panel se
  lo advierte, y la firma y el historial quedan anotados como **«su propia
  versión»** (también en el PDF).
- Si el responsable es un **grupo**, decide otra persona del grupo, no la que
  subió la versión.
- Un **administrador** que subió la versión y no es el responsable sigue sin
  poder decidirla.

Después: un archivo aprobado sin copiar (o cuya copia falló) muestra **«Poner
en una carpeta…»** (o «Poner en otra carpeta…») para quien lo aprobó o un
administrador; si la copia falló, también **«Copiar otra vez»** en la misma
carpeta. El estado dice dónde quedó: «En «Laboratorio / via salado»: versión 1
(fecha, quién)».

Trazabilidad: la línea «Aprobó» del historial dice **«Eligió ponerla en
«carpeta»»** y la línea del traslado dice quién la puso, cuándo, en qué carpeta
y qué versión quedó ahí; las dos salen en el PDF. Los flujos de antes del
09-11-2026 con carpeta destino siguen copiando ahí, como siempre.

Código: [`lib/flujo-aprobacion/traslado.ts`](lib/flujo-aprobacion/traslado.ts)
(`chocaConRevision`, `textoTraslado` con la carpeta),
[`trasladar.ts`](lib/flujo-aprobacion/trasladar.ts) (`carpetaElegida`: proyecto,
permiso de Trimble y regla de revisión; `trasladar(…, { carpetaId })`),
`decisiones.ts` (`decidir` con `destino`); pantalla `Archivos` (`Decision`,
`ElegirCarpeta`, `PonerEnCarpeta`). Rutas: `POST /api/flujo-aprobacion/aprobar`
acepta `destino` y `POST /api/flujo-aprobacion/trasladar` acepta `carpetaId`.

### Estado del documento y flujo cerrado (ajuste del 09-11-2026)

Pedido por el dueño: (1) después de tomar la decisión el flujo no se puede
editar, desactivar ni activar; (2) la columna **Estado** de la lista muestra el
estado del flujo del documento (por revisar, por aprobar, aprobado,
rechazado), solo aprobado en verde y rechazado en rojo, los demás en gris.
Aceptó el plan tal como se propuso. No cambia la base de datos.

**Columna Estado** (y la etiqueta del panel de detalles):

- **Por revisar** (gris): el archivo espera un paso que no es el último (por
  ejemplo «Revisa»).
- **Por aprobar** (gris): espera el último paso (por ejemplo «Aprueba»; en un
  flujo de un solo paso, ese).
- **Aprobado** (verde) y **Rechazado** (rojo).
- **Sin archivos** (gris): todavía no hay archivos registrados.
- Con **varios archivos**: «Rechazado» si alguno está rechazado (espera una
  corrección); si no, «Por revisar» o «Por aprobar» si alguno espera; y
  «Aprobado» solo cuando todos lo están. Al pasar el mouse se ve la cuenta
  («1 rechazado, 2 por aprobar»), que el panel también muestra al lado. Los
  retirados no cuentan.
- Un flujo desactivado lleva además una etiqueta gris pequeña **Desactivado**.
- «Vencido» ya no es un estado: la fecha de vencimiento sale en rojo. El filtro
  **Estado** ofrece Por revisar, Por aprobar, Aprobado, Rechazado y
  Desactivado.

(Desde el 19-11-2026 lo cierra la **última** decisión: ver «Cierre con la última decisión, sin tareas de Trimble y descripción resaltada».)

**Flujo cerrado**: desde la **primera decisión** (aprobar o rechazar un paso,
en cualquiera de sus archivos) **nadie** puede **editar, activar ni desactivar**
el flujo, ni quien lo creó ni un administrador. Se cierra desde la primera
firma porque, si después se cambiara un responsable, cambiaría quién firma lo
que sigue.

- El ⋮ de la lista y el del panel ya no ofrecen Editar, Activar ni
  Desactivar…, ni sale la papelera; el panel dice **«Flujo cerrado desde la
  primera decisión (DD-MM-AAAA, de quién)»**. El servidor también lo rechaza
  (409 `flujo-cerrado`) aunque alguien lo intente por fuera de la pantalla.
- El flujo **sigue trabajando**: se sigue decidiendo, se pone lo aprobado en
  una carpeta, se comenta y se saca el PDF, y avisa las versiones nuevas de
  sus archivos (desde el 10-11-2026 no entran solas: entran con «Reactivar el
  flujo», lo único que se puede hacer con un flujo cerrado además de decidir).
  «Revisar permisos de Trimble» sigue disponible.
- Un flujo que ya estaba **desactivado** cuando tuvo su primera decisión
  queda así: no se vuelve a activar.
- La fecha y la persona salen del **historial** (la primera línea «Aprobó un
  paso», «Aprobó» o «Rechazó» del flujo), que nunca se edita; por eso el
  cierre no se pierde cuando llega una versión nueva y se borran las firmas de
  la revisión anterior.
- Con los datos del 09-11-2026: «aprobar torre 2» (aprobado) y «flujo de
  aprobacion» (aprobado y desactivado) quedan cerrados; «aprobar diseño
  estructural» (3 archivos por aprobar) se puede seguir editando.

Código: [`lib/flujo-aprobacion/lista.ts`](lib/flujo-aprobacion/lista.ts)
(`estadoDocumento`, `estadoDocumentos`, filas con `vencido` y `cierre`),
[`flujos.ts`](lib/flujo-aprobacion/flujos.ts) (`primerasDecisiones`,
`textoCerrado`), `store.ts` (`decisiones`: las líneas de decisión del
historial), `service.ts` (`estado` devuelve `cierres`; `guardarFlujo` y
`cambiarEstado` rechazan un flujo cerrado); pantallas `ListaFlujos`,
`PanelFlujo` y `FlujoAprobacionApp` (después de decidir vuelve a leer los
flujos).

### Versión fija del flujo (fase 1 del ajuste del 10-11-2026)

Pedido por el dueño: «cuando se hace el flujo nuevo, la versión del archivo
debe ser estática: si Pepe en el flujo nuevo comparte la versión 4 y ese
documento se actualiza a versión 5, el flujo debe conservar que el documento
del flujo es versión 4, pero sí debería aparecer un mensaje diciendo que existe
una nueva versión, para ayudar al usuario a tomar una decisión». Mostró el
caso real: «CIRCUITOS TR2.rvt» estaba aprobado en versión 1 en «aprobar torre
2», subieron la versión 2 y el flujo la volvió a poner en revisión. Aceptó un
plan en dos fases; esta es la **fase 1**. Hay que volver a ejecutar
**`supabase/flujo-aprobacion.sql`**.

- Al guardar el flujo queda **fija la versión que cada archivo tiene en ese
  momento** (el formulario lo dice). El flujo revisa, firma, aprueba y copia
  **esa** versión.
- Si después suben una versión nueva, **no entra al flujo**: no reemplaza la
  versión en revisión, no reinicia los pasos, no abre otra revisión después de
  aprobar o rechazar y no manda tarea de Trimble. Solo queda anotada:
  - en el archivo, un aviso: **«Hay una versión más nueva en Trimble: versión
    5, subida por Pepe Gómez el 10-11-2026 11:36. Este flujo revisa la versión
    4.»** con **«Ver la versión 5»** (la abre en el visor para comparar); si la
    nueva tiene otro nombre, se dice;
  - en **Decidir**, el mismo aviso y «Tu decisión es sobre la versión 4, la de
    este flujo; la versión 5 no entra a este flujo. Si la que vale es la nueva,
    puedes rechazar esta diciendo el motivo». Antes, con una versión más nueva
    en Trimble no se dejaba decidir;
  - al decidir, el mensaje y el historial dicen **«Ojo: en Trimble ya existe la
    versión 5»** (o «una versión más nueva» si todavía nadie pulsó «Revisar
    ahora»);
  - en la lista, debajo del estado, **«Versión nueva en Trimble»**, y en el
    panel del flujo cuántos archivos la tienen;
  - en el historial, una línea por cada versión nueva vista, con quién la
    subió y cuándo: «Subió la versión 5 …: el flujo «…» sigue con la versión 4
    (la nueva no entra sola)». También sale en el PDF.
- **«Poner en una carpeta…»** copia exactamente la versión aprobada, aunque en
  Trimble ya haya una más nueva (ya funcionaba así).
- El estado del flujo (columna Estado) es el de las versiones del flujo: una
  versión nueva no lo cambia.
- Un archivo que se quitó del flujo y se vuelve a marcar, o que llega desde
  otro flujo, entra con la versión que tenga en ese momento.
- Para revisar la versión nueva, quien creó el flujo (o un administrador) usa
  **«Reactivar el flujo»** (sección siguiente). La fase 2 que se había
  propuesto (un flujo nuevo por cada versión) quedó sin hacer: el dueño
  prefirió reactivar el mismo flujo.
- **Datos que ya estaban**: el SQL devuelve a **«Aprobado»** los archivos que
  estaban aprobados y volvieron a «Nueva versión pendiente» por una versión
  nueva (como «CIRCUITOS TR2.rvt»): quedan con su versión aprobada (y quién la
  subió, sacado del historial) y la nueva pasa al aviso. Los que ya estaban en
  revisión con una versión nueva sin una aprobación anterior (por ejemplo, la
  imagen del flujo «revisar», versión 8) siguen así hasta que se decidan.

Código: [`lib/flujo-aprobacion/registro.ts`](lib/flujo-aprobacion/registro.ts)
(`planRegistro`: `version-nueva-vista`, `versionNueva`, una sola vez por
versión; se quita si la nueva desaparece), `revision.ts` (línea del historial
con quien subió la nueva, sin tarea; `enlaceNueva`), `decisiones.ts` (ya no
rechaza por una versión más nueva: la anota, `textoOtraVersion`), `lista.ts`
(`conVersionNueva`), `trazabilidad.ts`; pantallas `Archivos`
(`AvisoVersionNueva`, también en `Decision`), `ListaFlujos`, `PanelFlujo` y
`EditorFlujo`. Columna `aprobacion_archivos.version_nueva` (jsonb) y la
corrección de una sola vez en el SQL.

### Reactivar el flujo y cerrar las tareas de Trimble (10-11-2026)

(Desde el 19-11-2026 los flujos ya no crean ni cierran tareas de Trimble; «Reactivar el flujo» sigue igual y avisa por correo.)

Pedido por el dueño, con una captura del aviso «1 archivo tiene una versión
más nueva en Trimble…»: (1) solo cuando sale ese aviso, quien creó el flujo
tiene un botón para **reactivarlo**, y se guarda toda la trazabilidad; (2) la
**tarea de Trimble** que crea el flujo pasa a **cerrada** cuando se aprueba o
se rechaza. Aceptó el plan con sus supuestos. Hay que volver a ejecutar
**`supabase/flujo-aprobacion.sql`** (columna para las tareas).

**Reactivar el flujo**

- Sale **solo** cuando algún archivo del flujo tiene una versión más nueva en
  Trimble: en el aviso ámbar del panel (**«Reactivar el flujo…»**) y en el ⋮
  de la lista. Lo pueden usar **quien creó el flujo y los administradores**; el
  servidor lo vuelve a revisar (409 `sin-version-nueva` si no hay nada que
  reactivar).
- Primero pide confirmación con lo que entra: «CIRCUITOS TR2.rvt: entra la
  versión 2 (la versión 1 quedó aprobada)», o «quedó rechazada», o «todavía no
  se decidió: ya no se decidirá».
- Al confirmar: vuelve a leer Trimble (entra la versión más reciente); cada
  archivo con versión nueva la toma como la del flujo y queda **«Nueva versión
  pendiente de revisión»** desde el **primer paso** (con los pasos del flujo);
  el responsable recibe la **tarea de Trimble**. Los archivos sin versión nueva
  no cambian. La aprobación anterior sigue anotada («aprobada: v1»).
- Si el flujo estaba **desactivado**, queda activo.
- El flujo sigue **cerrado para editar**: pasos, responsables y archivos no
  cambian; reactivar solo hace entrar la versión nueva.
- **Trazabilidad**: no se borra nada. El historial anota «Reactivó «…»: entra
  «archivo» versión 2…» y, por archivo, «Entra la versión 2 (subida por …) al
  reactivar el flujo…; la versión 1 quedó aprobada». Las firmas y decisiones
  de la versión anterior siguen en el historial y en el PDF.
- Así también se revisa la **corrección de un plano rechazado**: B sube la
  versión corregida (sale el aviso) y quien creó el flujo lo reactiva.

**Cerrar las tareas de Trimble**

- Desde ahora se guarda en cada archivo el número de cada tarea que crea el
  flujo (columna `tareas`).
- Al **aprobar o rechazar un paso** se cierra la tarea de ese paso; si la tarea
  agrupaba varios archivos, se cierra cuando ya ninguno espera ese paso. Con la
  decisión final se cierra la última.
- La tarea **«Corregir»** (a quien subió un plano rechazado) se cierra cuando
  su versión corregida entra con «Reactivar el flujo». Al reactivar, también se
  cierran las tareas de la versión que se reemplaza.
- Trimble no documenta cómo se cierra una tarea por su API: se manda `PATCH
  /todos/{id}` con estado **`CLOSED`** y, si no lo acepta, **`DONE`**; una
  respuesta que dice otro estado no cuenta. El historial dice «Cerró la tarea
  de Trimble «…»: Trimble la dejó en estado CLOSED» o «No se pudo cerrar…».
  **Nunca bloquea una decisión.**
- **«Prueba de conexión con Trimble» → tarea** ahora también intenta cerrar la
  tarea de prueba y la vuelve a leer: así se sabe en el proyecto real si
  Trimble acepta `CLOSED` o `DONE`.
- Las tareas creadas **antes** de este cambio no se cierran solas (no se guardó
  su número).
- **Confirmado en Trimble real (10/11-11-2026, proyecto Laboratorio)**: las
  tareas de «CARGAR ARCHIVO» y «prueeba de cerrar tarea» quedaron **«Cerrada»**
  en ToDo de Trimble al decidir su paso (`PATCH` con `CLOSED`). En la prueba
  de conexión salió «NEW» porque se leyó al instante: ahora la prueba espera 4
  segundos antes de leerla otra vez. Según el Swagger de Trimble, los estados
  son `NEW`, `IN_PROGRESS`, `RESOLVED`, `BLOCKED` y `CLOSED`.

Código: [`lib/flujo-aprobacion/reactivar.ts`](lib/flujo-aprobacion/reactivar.ts)
(`reactivarFlujo`), `registro.ts` (`planReactivar`, línea
`version-reactivada`), [`tareas.ts`](lib/flujo-aprobacion/tareas.ts)
(`sigueEsperando`, `tareasPorCerrar`, `guardarTareas`, `cerrarTareas`),
`avisos.ts` (`cerrarTarea`, `ESTADOS_CIERRE`; los avisos dicen qué piden),
`decisiones.ts` (`notificar` guarda las tareas; `decidir` cierra la del paso),
`routes.ts` (`actualizarTarea` = PATCH), `prueba.ts`; pantallas `PanelFlujo`,
`ListaFlujos`, `FlujoAprobacionApp`, `PruebaFase0`. Ruta `POST
/api/flujo-aprobacion/flujos/reactivar` (`{ id, version }`). Columna
`aprobacion_archivos.tareas` (jsonb).

### Cuadro flotante para crear y editar (10-11-2026)

Pedido por el dueño con un dibujo (sobre el cuadro de tareas de Trimble): al dar
clic en **Nuevo**, la pantalla se oscurece con un tono transparente y sale un
**cuadro flotante** con los datos. Aceptó la propuesta **sin «Usuario asignado»
general**: el flujo ya tiene un responsable por paso (decisión del 09-11).

- Cuadro blanco al centro, **«Crear flujo»** (o «Editar «hito»») en negrita y
  **✕** arriba a la derecha; **Cancelar** y **Guardar** abajo, siempre a la
  vista (lo de adentro se desplaza).
- Campos en el orden del dibujo: **Título** (si está vacío, línea roja y «Se
  requiere este campo.»), **Descripción** (antes «Notas»), **Fecha de
  vencimiento** (opcional, se escribe **DD-MM-AAAA** con calendario, el mismo
  campo de Compras), **Archivos** (etiquetas + «+ Agregar archivos») y
  **Agregar pasos** («Realiza» primero; cada paso con su nombre y responsable;
  «+ Adicionar paso»).
- **Formulario limpio** (pedido del dueño con captura, mismo día): sin los
  textos de ayuda bajo Archivos («Queda fija la versión…»), junto a «Realiza»
  («quien sube el archivo…») y bajo el último paso («El responsable de este
  paso aprueba el archivo»). Siguen como texto emergente al pasar el mouse.
- **«+ Agregar archivos»** abre un segundo cuadro flotante **«Añadir
  archivos»**, como el «Añadir referencias» de Trimble (pedido con captura):
  «Puede seleccionar más de un archivo a la vez.», el nombre del proyecto
  (Laboratorio) y la carpeta abierta con «‹» para volver, carpetas con su icono
  y «›» (un clic la abre), archivos con casilla, icono y versión; «Marcar todos»
  de la carpeta abierta. Las marcas se conservan al pasar de una carpeta a
  otra; abajo dice cuántos van. Los archivos que ya están en el flujo salen
  marcados y no se pueden volver a elegir (se quitan con la ✕ de su etiqueta).
  Nada cambia en el formulario hasta **«Añadir archivos»**; **Cancelar**, ✕ o
  Escape cierran solo ese cuadro. Sin las pestañas de equipo y enlace de
  Trimble: solo se eligen archivos del proyecto.
- **Guardar** se ve pálido mientras falte algo y abajo dice qué falta; al
  guardar, el cuadro se cierra y el panel de la derecha abre el flujo.
- **Editar** abre el mismo cuadro; detrás queda el detalle del flujo.
- **Un clic afuera no lo cierra.** Con algo escrito, ✕, Cancelar o Escape
  preguntan «¿Cerrar sin guardar? Se pierde lo que escribiste.» (Seguir
  editando / Cerrar sin guardar).

Código: [`components/flujo-aprobacion/EditorFlujo.tsx`](components/flujo-aprobacion/EditorFlujo.tsx)
(el cuadro), [`ElegirArchivos.tsx`](components/flujo-aprobacion/ElegirArchivos.tsx)
(«Añadir archivos»; usa `api.carpeta`, la misma lectura de carpetas del
`Explorador` de Publicar, y guarda la ruta igual) y `FlujoAprobacionApp.tsx` (`ventanaEditor`: Nuevo y Editar ya no
van en el panel).

### Panel del flujo más limpio (11-11-2026)

Pedido por el dueño con dos capturas («ocultar textos para descontaminar la
vista»). Nada se borra: lo que se quitó de la vista sale como **texto emergente**
al pasar el mouse.

- **Detalles**: el recuadro gris «Flujo cerrado desde la primera decisión…»
  pasa a una etiqueta pequeña **«Cerrado»** junto al estado; el texto completo
  sale al pasar el mouse (desde el 19-11-2026: «…desde la última decisión…»).
- **Archivos**, en la tabla:
  - Bajo el nombre ya no salen la carpeta ni «Subió …»: van en el texto
    emergente del nombre (que sigue abriendo la versión en Trimble).
  - Bajo el estado ya no salen las firmas («✓ Revisa: …») ni «➜ En «carpeta»:
    versión 1»: van en el texto emergente de la etiqueta del estado. Una copia
    que necesita atención (error, pendiente, otro archivo con ese nombre)
    **sigue visible**, con sus botones; también el aviso de versión nueva.
  - La columna **Espera** solo sale si algún archivo de la lista espera un paso
    o está rechazado (paso y responsables; o «Corregir» con el motivo; el resto
    en el texto emergente). Sin nada esperando, sin «—».
  - Se quitó el enlace **Historial** de cada archivo: el bloque **Historial**
    del flujo, más abajo, tiene todo. La última columna solo sale con
    **Decidir** o **Poner en una carpeta…**.
- **Permisos de Trimble** ya no aparece como bloque fijo: sale cuando se pide
  con **⋮ → Revisar permisos de Trimble**. El menú ⋮ del panel se abre hacia la
  derecha (antes el borde del panel cortaba sus textos, captura del 11-11-2026).

Código: `components/flujo-aprobacion/Archivos.tsx` (`conEspera`,
`conAcciones`, `columnas`, `ayudaArchivo`, `ayudaEstado`) y
`PanelFlujo.tsx` (etiqueta «Cerrado», `conPermisos`).

### Código de cada flujo y texto de las tareas de Trimble (11-11-2026)

(Los códigos FLUJO-01 siguen; las tareas de Trimble se quitaron el 19-11-2026.)

Pedido por el dueño con una captura de ToDo de Trimble: (1) códigos para los
flujos («flujo 01»); (2) el título de la tarea, solo el del flujo; (3) la
descripción, solo la del flujo; (4) la fecha de vencimiento del flujo; (5) el
tipo «Flujo de aprobación». Aceptó el plan («Sí, hazlo así»). Hay que volver a
ejecutar **`supabase/flujo-aprobacion.sql`** (columna `codigo`).

- **Código**: cada flujo tiene un número por proyecto en orden de creación,
  que se muestra como **FLUJO-01**, FLUJO-02… (FLUJO-105 pasado el 99). Lo pone
  la base de datos al crear el flujo (un trigger con bloqueo por proyecto) y
  nunca cambia; los flujos que ya existían lo recibieron por fecha de creación.
  Se ve arriba del nombre en la lista y en el panel, en el PDF de trazabilidad
  («FLUJO-01 · CARGAR ARCHIVO») y se busca por él («flujo 01», «FLUJO-01»).
- **Tarea de Trimble**: arriba, el código (donde Trimble pone «LABO-4»); título:
  solo el del flujo; descripción: solo la del flujo (si no tiene, el título,
  porque Trimble la exige); fecha de vencimiento: la del flujo (al mediodía de
  Colombia, para que salga ese mismo día); tipo: **«Flujo de aprobación»**.
  Ya no dice el paso, el archivo, el enlace ni el motivo del rechazo: eso se
  ve en la extensión (Me toca). Todas las tareas de un flujo se ven iguales.
- **Si Trimble no acepta algo**, se vuelve a intentar sin eso, para que el
  responsable siempre reciba su tarea: el tipo pasa a **«Solicitud»** (la lista
  de tipos de Trimble es fija) y luego sin tipo; si dice que el código ya está
  usado, sale **FLUJO-01-2**, FLUJO-01-3…; luego sin fecha; y al final con el
  texto de antes. El historial dice con qué salió («Tarea de Trimble FLUJO-01
  para Luz: «Revisar: plano.pdf (Revisa) — hito» (tipo «Solicitud»: Trimble no
  aceptó «Flujo de aprobación»)»). Sin permiso (401/403) no insiste.
- Sin código todavía (antes de ejecutar el SQL), la tarea va sin código y
  Trimble le pone el suyo.
- **Lista** (pedido del mismo día, con captura): se quitó el filtro **Grupos**
  (no se usa; quedan Propietario, Usuarios, Estado, Fecha de vencimiento y
  «Tengo por revisar») y los flujos salen **del más nuevo al más viejo** según su
  código (FLUJO-12, FLUJO-11…), activos o desactivados; los que aún no tienen
  código, al final.
- **Decidir solo el responsable del paso** (pedido del mismo día, con captura):
  el botón **Decidir** sale solo al responsable del paso (o a cualquiera de su
  grupo); **los administradores ya no deciden por el responsable** y el servidor
  lo rechaza («…lo decide X, su responsable (los administradores no deciden por
  el responsable)»). Única excepción: un paso **sin responsable** (flujos de
  antes) lo decide un administrador, para que el archivo no quede trancado (hoy
  solo FLUJO-01, desactivado y sin archivos esperando). Lo demás sigue igual: el
  responsable decide aunque haya subido esa versión; en un grupo, otro miembro.
- **«Prueba de conexión con Trimble» oculta** (pedido del mismo día: «ya no es
  necesaria»): el ⋮ de arriba solo tiene «Exportar trazabilidad (todos los
  flujos)…». El código de la prueba (`PruebaFase0.tsx`, `prueba.ts` y la ruta
  `/api/flujo-aprobacion/prueba`) se conserva por si Trimble cambia y hay que
  volver a probar; para mostrarla, devolver la opción del menú en
  `FlujoAprobacionApp.tsx`. Las menciones a la prueba en este README son de
  antes de esta fecha.
- **«Revisar permisos de Trimble» oculto** (pedido del mismo día): ya no está en
  el ⋮ del panel (queda Editar, Reactivar el flujo… y Activar/Desactivar). El
  código (`Permisos.tsx`, la ruta `permisos`) se conserva para volver a mostrarlo.
- **Tablero** (pedido del mismo día, con captura): debajo del título hay **4
  tarjetas**: **Flujos** (total, con cuántos activos y desactivados), **Por
  revisar**, **Por aprobar** y **Aprobados** (cuántos flujos tienen ese estado
  en la columna Estado, y debajo cuántos de sus archivos: «4 archivos esperando
  aprobación»). Cuentan todos los flujos, aunque la lista esté filtrada. Otro
  clic, o «Flujos», muestra todos. Los rechazados siguen en la columna Estado y
  en el filtro.
  - **Desde el 12-11-2026** (pedido con captura: «si hay 4 pendientes por
    aprobar por Pepe, abajo se muestren esas cuatro»), el clic en una tarjeta
    deja en la lista **solo los flujos de quien entró**: «Por revisar», los que
    tienen archivos esperando su revisión (es responsable del paso que espera,
    o miembro del grupo responsable, y no es el último); «Por aprobar», los que
    tienen archivos esperando su aprobación (el último paso); «Aprobados», los
    aprobados donde fue responsable de un paso o decidió. Cada tarjeta dice
    debajo cuántos son («2 te tocan», «3 con tu participación»); el número
    grande sigue siendo el de todo el proyecto. Un flujo con un archivo en
    revisión y otro esperando tu aprobación sale en «Por aprobar» aunque su
    Estado diga «Por revisar». El filtro **Estado** de la lista sigue mostrando
    todos los flujos de ese estado. Si no hay ninguno, la lista lo explica («No
    tienes archivos esperando tu aprobación…»). Código: `lista.ts` (`esMia`,
    `misRevisar`, `misAprobar`, `participe`, `filtro.tarjeta`,
    `resumen.mios`), `Tablero.tsx`.
- La barra azul «Archivos revisados: no hay versiones nuevas · Revisar ahora»
  quedó como una línea pequeña debajo de las tarjetas; cuando la revisión
  encuentra versiones nuevas o errores, sale el aviso completo como antes.
- **«Abrió el archivo» en el historial** (pedido del mismo día, con captura;
  aceptado «anotando solo a quien recibió el aviso»): cuando la persona avisada
  abre el archivo **desde la extensión** (clic en el nombre del archivo en la
  tabla, o «Ábrela en Trimble» al decidir), el historial anota, por ejemplo:
  «Abrió la versión 1 de «CT-0001…» como responsable de «revisa»; lo avisó la
  tarea de Trimble FLUJO-10 del 11-11-2026 13:38 (2 minutos antes)».
  - Se anota solo a quien recibió el aviso: el responsable del paso que espera
    (o alguien de su grupo) y, si el archivo fue rechazado, quien lo subió («que
    le rechazaron, para corregirla»). A los demás no.
  - Solo la primera vez que cada persona abre cada versión; con una versión
    nueva se anota otra vez. Sale también en el PDF de trazabilidad.
  - **Límite**: Trimble no registra quién abre un archivo en su visor (su
    registro de actividad solo tiene descargas, `FILE_DOWNLOAD`), así que si la
    persona lo abre directo desde el explorador de Trimble no se puede anotar.
  - Si anotar falla, el archivo se abre igual.
- **Prueba de conexión → tarea**: prueba primero este formato (código
  «PRUEBA-hhmmss», título, vencimiento mañana, tipo «Flujo de aprobación», luego
  «Solicitud»…) y dice qué aceptó Trimble; después de cerrarla espera 4
  segundos antes de leerla otra vez.

Código: `supabase/flujo-aprobacion.sql` (columna `codigo`, índice único
`(proyecto, codigo)`, trigger `aprobacion_codigo_flujo`), `flujos.ts`
(`codigoFlujo`), `avisos.ts` (`textosTarea`, `TIPOS_TAREA`,
`variantesTarea`, `enviarAviso` con respaldo), `decisiones.ts` (`notificar`
calcula el código alterno), `tareas.ts` (la tarea guarda su código), `lista.ts`
(buscar por código), `service.ts` (nombre del PDF), `prueba.ts`
(`formatosTarea`, `ESPERA_RELEER_MS`); pantallas `ListaFlujos` y `PanelFlujo`.

### Correos propios de la extensión (11-11-2026, fase 1)

Pedido del dueño: que la extensión le mande **su propio correo** al responsable
cuando le toca un paso, con un botón que lo lleve a la extensión, aparte del
correo de las tareas de Trimble y configurable. Plan aceptado en fases; esta es
la fase 1 (el envío). La fase 2 (ventana de configuración, con la opción de no
crear la tarea de Trimble para que solo llegue este correo) está en la sección
siguiente y la fase 3 (enlace al flujo exacto, recordatorio de vencidos) en la
de después.

- **Cuándo sale**: en los mismos momentos que la tarea de Trimble: un archivo
  entra al flujo, pasa al paso siguiente, entra una versión con «Reactivar el
  flujo», y al rechazar (a quien subió la versión). Sale **aunque Trimble no
  cree la tarea**. Va a cada persona responsable y a cada miembro del grupo
  responsable, uno por uno (cada quien con su nombre; nadie ve los correos de
  los demás), a la dirección que la persona tiene en Trimble. Hasta 25 personas
  por aviso; las retiradas del proyecto no.
- **Qué dice**: asunto «FLUJO-01 · Te toca «Revisa»: título del flujo» (o
  «FLUJO-01 · Rechazado: corrige «archivo» — título»); dentro, el proyecto, el
  código y título del flujo, su descripción, el vencimiento (DD-MM-AAAA), los
  archivos con su versión y su enlace al visor, el motivo del rechazo y dónde
  subir la corrección, y el botón **«Abrir Flujo de aprobación»**.
- **El botón** abre la extensión en ese proyecto:
  `https://web.connect.trimble.com/projects/<proyecto>/extension/<id>/flujo_aprobacion_open`.
  El id (`8e7cd6d3-3e0e-16d7-12f4-02d6a673090e`) sale de la dirección que el dueño
  copió con la extensión abierta en su proyecto; no es un hash del manifiesto,
  así que Trimble podría darle otro en otro proyecto (`FLUJO_EXTENSION_ID` en
  Vercel lo reemplaza; en la fase 2 quedará editable por proyecto).
- **Historial**: «Envió el correo de aviso — Correo a Luz Pérez <luz@obra.co>:
  «…»» o «Correo de aviso no enviado» con el motivo en palabras (clave de Gmail
  mala, sin conexión, dirección rechazada, límite diario, «sin correo en
  Trimble: Pepe»). Sale también en el PDF de trazabilidad. El mensaje que ve
  quien decide dice la tarea y el correo.
- **Enviar correo de prueba** (desde la fase 2, dentro de ⋮ → «Correos de
  aviso…», solo administradores): manda un ejemplo a tu propio correo, desde la
  cuenta configurada, para confirmar la clave y probar el botón. Si falta la
  cuenta lo dice («en Vercel faltan las variables…»). El dueño confirmó el
  11-11-2026 que el correo llega.
- **La cuenta**: un Gmail con verificación en dos pasos y una **contraseña de
  aplicación**; solo en Vercel: `FLUJO_CORREO_USUARIO` (la dirección),
  `FLUJO_CORREO_CLAVE` (las 16 letras; los espacios se ignoran) y
  `FLUJO_CORREO_NOMBRE` (opcional, el nombre que ven). Las variables valen desde
  la publicación siguiente. Sin las dos primeras no sale ningún correo ni se
  anota nada. Gmail permite unos 500 correos al día.
- Se probó: el texto y el HTML del correo (lo escrito por las personas se
  escapa), los destinatarios, los errores, el envío dentro del flujo y la
  prueba, con una cuenta falsa; y la conexión real a `smtp.gmail.com:465` con
  un usuario inventado (Gmail respondió 535 y el mensaje dice «Gmail no aceptó
  el usuario o la clave…»). El envío real se confirma con «Enviar correo de
  prueba».

Código: `correo.ts` (`enlaceExtension`, `armarCorreo`, `destinatarios`,
`enviarCorreos`, `mensajeErrorCorreo`, `correoPrueba`), `smtp.ts`
(`correoDesdeEntorno`, nodemailer 10.2.1 con Gmail), `avisos.ts` (cada aviso
lleva `correo: DatosCorreo`), `decisiones.ts` (`notificar` manda el correo
después de la tarea), ruta `POST /api/flujo-aprobacion/correo-prueba`,
`api.correoPrueba`; menú ⋮ de `FlujoAprobacionApp`.

### Correos de aviso: la configuración (11-11-2026, fase 2)

Con el correo de prueba recibido, el dueño pidió «sigue con la fase 2». En
**⋮ → «Correos de aviso…»** (solo administradores del proyecto en Trimble) se
elige, por proyecto (el 12-11-2026, ya configurada —correos sí, tarea de Trimble
no—, el dueño pidió **ocultar esa opción del menú**: la ventana sigue en el
código y se vuelve a mostrar con `oculto: !datos?.esAdmin` en
`FlujoAprobacionApp`):

- **Qué se envía**: «Enviar los correos de la extensión» y «Crear también la
  tarea de Trimble». Si se quita la tarea, Trimble no crea la tarea ni manda su
  correo, y **solo llega el de la extensión** (lo que pidió el dueño: no usar
  el correo de tareas). No se puede quitar la tarea si los correos están
  apagados o si Vercel no tiene la cuenta de Gmail: nadie recibiría avisos.
- **Cuándo**: «Cuando a alguien le toca un paso» (al entrar el archivo, al
  pasar al paso siguiente o al reactivar el flujo) y «Cuando rechazan un
  archivo» (a quien subió la versión). Si un aviso queda sin tarea y sin
  correo, el historial lo dice: «No se avisó a Luz…: en «Correos de aviso»
  están apagados la tarea de Trimble y el correo de este aviso».
- **Textos**: el asunto y el texto del comienzo de cada correo («Te toca un
  paso» y «Archivo rechazado»), con datos entre llaves que se ponen con un
  clic: `{codigo}`, `{flujo}`, `{paso}`, `{archivo}` («A-101.pdf y 2 más»),
  `{version}`, `{vence}` (DD-MM-AAAA), `{proyecto}`, `{persona}` (quien
  recibe) y `{quien}` (quien rechazó). Un dato que no existe no deja guardar.
  El resto del correo (descripción, vencimiento, archivos, motivo y botón)
  siempre va. «Volver a los textos de antes» deja los de la fase 1.
- **Enviar copia a**: hasta 5 correos; cada uno recibe **una** copia de cada
  aviso (va en el primer correo que sale, en CC).
- **Dirección de la extensión en este proyecto**: se pega la dirección del
  navegador con la extensión abierta; se toma el código de la extensión y se
  revisa que sea de este proyecto. Vacía, se usa la de siempre (o
  `FLUJO_EXTENSION_ID`). Debajo dice qué abre el botón del correo.
- **Vista previa** al lado, con datos de ejemplo, que cambia mientras se
  escribe; avisos de quién se queda sin aviso; «Enviar correo de prueba» (usa
  lo guardado: con cambios sin guardar está apagado).
- Se guarda con versión: si otro administrador guardó antes, sale «Otro
  administrador cambió los correos de aviso…» y lo escrito sigue en pantalla.
  Cada cambio queda en el historial del proyecto («Cambió los correos de aviso:
  Crear también la tarea de Trimble: no; Enviar copia a: …»).
- Sin nada guardado, o si la tabla no existe todavía, los avisos siguen como
  en la fase 1 (tarea + correo): un aviso nunca se detiene por la configuración.
- Los mensajes al registrar o reactivar dicen «Se avisó a los revisores con 1
  tarea de Trimble y 2 correos».
- **SQL**: tabla nueva `aprobacion_config_correo` (una fila por proyecto,
  `datos` jsonb, `version`), con RLS y sin borrar. Hay que **volver a ejecutar
  `supabase/flujo-aprobacion.sql`**; se probó dos veces seguidas en PGlite.

Código: `configCorreo.ts` (`ConfigCorreo`, `TEXTOS_INICIALES`, `DATOS_TEXTO`,
`rellenar`, `conInicial`, `idDeExtension`, `revisarConfigCorreo`,
`advertenciasCorreo`, `cambiosCorreo`), `correo.ts` (`valoresCorreo`,
`datosEjemplo`, `configDe`, `leerCorreos`, `guardarCorreos`, copia en
`enviarCorreos`), `store.ts` (`configCorreo`, `guardarConfigCorreo`),
`decisiones.ts` (`notificar` lee la configuración; `resumenAvisos`), ruta
`GET/POST /api/flujo-aprobacion/correos`, pantalla `ConfigCorreos.tsx`.

### El botón abre el flujo y recordatorio diario (12-11-2026, fase 3)

Pedido del dueño: «sigue con la fase 3, y ocultas la pestaña de correo de
aviso» (con captura del menú ⋮). Ya en Trimble real los avisos salían solo por
correo (FLUJO-13 «correo solo»).

- **El botón del correo abre ese flujo.** Trimble no tiene una dirección que
  abra una extensión en una pantalla dada, así que cada correo lleva un enlace
  propio para cada persona (un código al azar que nadie puede adivinar), que
  pasa por esta app (`/api/flujo-aprobacion/ir/<código>`): anota el clic y
  lleva a la persona a la extensión en su proyecto de Trimble. Cuando la
  extensión abre, pregunta si esa misma persona de Trimble hizo clic en los
  últimos 20 minutos y, si sí, **abre el panel de ese flujo** (con «Me toca» si
  le toca algo). Cada clic abre el flujo una vez; a otra persona que use el
  enlace se le abre la extensión normal. El enlace sirve 60 días; vencido o
  inexistente muestra «Este enlace ya no sirve…». El botón dice «Abrir el flujo
  FLUJO-13».
- El historial anota **«Entró desde el correo»**: «Entró al flujo con el botón
  del correo «te toca» enviado el 12-11-2026 07:49».
- El botón del **correo de prueba** también pasa por ahí: al hacer clic, la
  extensión dice «Entraste con el botón del correo de prueba: el botón funciona».
- **Recordatorio diario de vencidos** (Vercel Cron, todos los días a las 7:00
  de Colombia, `/api/flujo-aprobacion/recordatorios`): a quien tenga archivos
  esperando su paso en un flujo **activo cuyo vencimiento ya pasó** le llega un
  correo por proyecto con todos sus vencidos («Recordatorio: 2 archivos vencidos
  esperan tu paso — SELVIA»; por flujo: código, título, «Venció el 10-11-2026
  (hace 2 días) · paso «Revisa»» y los archivos con su enlace), y un botón que
  abre el flujo (o la extensión con «Tengo por revisar» si son varios flujos).
  - Como corre sin sesión de Trimble, escribe a las personas a las que fue el
    correo «te toca» de ese archivo y paso, al correo al que fue (lo guarda cada
    enlace). Los pasos avisados **antes de esta fase** no tienen ese registro y
    no reciben recordatorio; los avisos nuevos sí.
  - Una vez al día por persona; el historial anota «Recordatorio de vencido —
    Recordatorio a Luz…: «modelo.rvt» espera «Revisa»; el flujo venció el
    10-11-2026» (usuario «Recordatorio automático»), o «Recordatorio no
    enviado» con el motivo. Hasta 200 recordatorios por día.
  - Se apaga con «Recordatorio diario de vencidos» en «Correos de aviso» (oculta;
    viene encendido) o apagando los correos de la extensión.
  - Con `CRON_SECRET` puesta en Vercel, solo Vercel puede llamar esa ruta (como
    las de Manuales y Publicar).
- **SQL**: tabla nueva `aprobacion_enlaces_correo` (código, proyecto, flujo,
  persona, correo, tipo, archivos, paso, clic, uso, día del último
  recordatorio), con RLS y sin borrar. Hay que **volver a ejecutar
  `supabase/flujo-aprobacion.sql`**; probada dos veces en PGlite. Sin la tabla,
  los correos salen con el botón de antes (abre la extensión).
- `FLUJO_URL_PUBLICA` (opcional, Vercel): la dirección de la app para los
  enlaces; por defecto la de cada solicitud o `https://trimble-docs.vercel.app`.

Código: `enlaces.ts` (`nuevoToken`, `crearEnlace`, `abrirEnlace`,
`tomarPendiente`, `MINUTOS_CLIC`, `DIAS_ENLACE`), `recordatorios.ts`
(`armarRecordatorio`, `enviarRecordatorios`), `correo.ts` (`marcoCorreo`,
`bloqueFlujo`, `textoBoton`, `enlacePara` en `enviarCorreos`), `store.ts`
(enlaces y `flujosVencidos`), rutas `GET /ir/[token]` (pública),
`POST /pendiente` y `GET /recordatorios` (cron), `vercel.json`;
`FlujoAprobacionApp` pregunta `api.pendiente()` al cargar.

(Desde el 19-11-2026 no hay casilla «Crear también la tarea de Trimble»: el correo es el único aviso.)

### Un archivo en varios flujos activos (19-11-2026)

Pedido del dueño: quitar el aviso «… ya está en el flujo activo «…»: un archivo
solo puede estar en un flujo activo». Como la herramienta sirve para revisar,
aprobar, inspeccionar o auditar, un mismo archivo puede necesitar varios
procesos a la vez (por ejemplo, la aprobación del diseño y la inspección de
calidad).

- **Un archivo puede estar en varios flujos activos.** Crear, activar o
  reactivar un flujo ya no se detiene por eso.
- **Cada flujo lleva su propia revisión del archivo**: sus pasos,
  responsables, firmas, versión fija, rechazo y corrección, carpeta de lo
  aprobado, tareas de Trimble, correos y recordatorios. Aprobar o rechazar en
  un flujo no cambia nada en el otro.
- Una **versión nueva** que se sube a Trimble queda anotada en cada flujo
  donde está el archivo («Hay una versión más nueva en Trimble»), y cada uno decide si
  la hace entrar con «Reactivar el flujo».
- El **tablero** cuenta el archivo en cada flujo donde está (son revisiones
  distintas).
- Antes, un archivo que pasaba de un flujo cerrado a uno nuevo «se movía» con
  su registro (en el historial: «Archivo que cambió de flujo»). Ahora el flujo
  nuevo empieza su propio registro y el flujo viejo conserva el suyo como
  quedó. Las anotaciones viejas se siguen viendo igual.
- **SQL**: quita el disparador `aprobacion_flujos_archivos` (y su función
  `aprobacion_revisar_archivos`) y cambia la clave de `aprobacion_archivos`
  de «un registro por archivo en el proyecto» (`proyecto, file_id`) a «uno por
  archivo y flujo» (`flujo_id, file_id`, índice único
  `aprobacion_archivos_flujo_archivo`). Hay que **volver a ejecutar
  `supabase/flujo-aprobacion.sql`**. Se probó dos veces en PGlite, sobre una
  base nueva y sobre una con el SQL de antes. Mientras no se ejecute, crear el
  segundo flujo con el mismo archivo dice que falta correr el SQL.
- Sigue igual: una carpeta en un solo flujo activo (solo flujos de antes del
  09-11-2026) y la regla de no poner lo aprobado donde un archivo con ese
  nombre va por un flujo activo.

Código: `planRegistro` (`registro.ts`) solo mira los registros del propio
flujo y ya no tiene `archivo-cambio-flujo`; se quitó `conflictosArchivos`
(`flujos.ts`) de `guardarFlujo`, `cambiarEstado` y `reactivarFlujo`; el
`memoryStore` exige un registro por `flujoId, fileId`. Pruebas:
`registro.test.ts`, `service.test.ts` y `decisiones.test.ts` (el mismo archivo
en dos flujos, cada uno decide por su cuenta).

### Cierre con la última decisión, sin tareas de Trimble y descripción resaltada (19-11-2026)

Pedido del dueño, con dos capturas (el panel de «Revisión de informe de
tensionamiento» y el historial de «planes de suministro» con líneas «Cerró la
tarea de Trimble» y «Avisó (tarea de Trimble)»): «1. cambia la regla "la
primera decisión cierra el flujo" para que sea la última decisión la que
cierra el flujo, ejemplo pepe tiene que revisar y juan tiene que aprobar
entonces cuando juan apruebe el flujo se cierra. 2. elimina totalmente la
creación de tareas en trimble al crear y cerrar flujos. 3. resalta el texto de
la descripción…». Sin cambios de SQL.

**1. La última decisión cierra el flujo.**

- Un flujo queda **cerrado** cuando **todos sus archivos** (sin contar los
  retirados) quedan **aprobados en su último paso**. Con un solo archivo:
  Pepe revisa (el flujo sigue abierto), Juan aprueba (se cierra).
- Con varios archivos, se cierra cuando se aprueba el último que faltaba.
  Aprobar un paso intermedio o **rechazar** no lo cierra (el rechazado espera
  su corrección).
- Mientras está abierto, quien lo creó o un administrador lo puede **editar**
  (por ejemplo, cambiar el responsable de «Aprueba» después de que Pepe
  revisó), **activar** o **desactivar**. Cada archivo en proceso conserva su
  copia de los pasos, y el responsable que vale es el del flujo como está
  ahora. Ojo: si se cambia el responsable de un paso que ya espera, a la
  persona nueva no le llega correo en ese momento.
- Cerrado: nadie edita, activa ni desactiva (tampoco un administrador); se
  puede comentar, sacar el PDF y, si hay una versión nueva, **«Reactivar el
  flujo»**. Al reactivar, la versión nueva entra a revisión y el flujo **se
  vuelve a abrir** hasta su nueva última aprobación.
- La etiqueta **«Cerrado»** dice al pasar el mouse «Flujo cerrado desde la
  última decisión (DD-MM-AAAA, de quién): todos sus archivos quedaron
  aprobados…». La fecha y la persona son la última aprobación del flujo en el
  historial.
- Los flujos que estaban cerrados por una primera decisión y todavía tienen
  archivos sin aprobar **quedan abiertos** otra vez. Los aprobados siguen
  cerrados.

**2. Sin tareas de Trimble.** Los flujos ya no crean ni cierran tareas (ToDo)
en Trimble: ni al guardar, ni al pasar de paso, ni al rechazar, ni al
reactivar. El único aviso es el **correo de la extensión** (y el recordatorio
diario). Si no se puede enviar (no hay cuenta de Gmail en Vercel, o ese aviso
está apagado), el historial dice «No se avisó a … : …». En «Correos de aviso»
(oculta en el menú desde el 12-11-2026) ya no está la casilla «Crear también
la tarea de Trimble», y los correos no se pueden apagar del todo (cada aviso
sí, en «Cuándo»). «Abrió el archivo» ya no menciona la tarea. Las tareas que
ya se habían creado **siguen en Trimble** como estaban (se pueden cerrar a
mano en ToDo); las líneas viejas del historial («Avisó (tarea de Trimble)»,
«Cerró la tarea de Trimble») se siguen viendo.

**3. Descripción resaltada.** En el panel, la **Descripción** va en un
recuadro azul claro con una franja azul a la izquierda y letra azul oscuro.

Código: `cierresFlujos` en [`flujos.ts`](lib/flujo-aprobacion/flujos.ts)
(reemplaza a `primerasDecisiones`; `service.ts` lo calcula con los archivos
y las decisiones del historial); `avisos.ts` solo arma los avisos del correo;
`notificar` en `decisiones.ts` solo envía correos; se borró `tareas.ts`;
`TrimbleFlujo` ya no tiene `crearTarea`/`actualizarTarea`; `cerrarTarea`
pasó a `prueba.ts` (solo la prueba de conexión oculta); `configCorreo.ts`
sin `tareasTrimble`; `PanelFlujo.tsx` (descripción). Pruebas:
`decisiones.test.ts` (Luz revisa y sigue abierto; Pepe aprueba y se cierra;
dos archivos; un rechazo; reactivar lo vuelve a abrir), `lista.test.ts`,
`reactivar.test.ts`, `correo.test.ts`.

### «Realiza» con el nombre de quien creó el flujo (19-11-2026)

Pedido del dueño, con una captura de «FLUJO-15 · checkeo de ascensores»: «en
la fila realiza coloca el nombre del usuario creador del flujo, para mejor
entendimiento». En el panel, **Pasos y responsables** ya no dice «Realiza:
quien sube cada versión (y la corrige si la rechazan)» sino **«Realiza:
Ana Ruiz»**: el nombre de quien creó el flujo, sin el correo que
Trimble le agrega (el correo sigue en «Creado/a»). Al pasar el mouse dice
«Quien creó el flujo. Si rechazan un archivo, el correo de corrección le
llega a quien subió esa versión»: **la regla del rechazo no cambió**. Los
flujos sin creador guardado siguen con el texto de antes. Sin SQL.

Código: `nombreCreador` en [`flujos.ts`](lib/flujo-aprobacion/flujos.ts)
(quita el «(correo)» del final del nombre) y la fila en `PanelFlujo.tsx`.
Prueba en `flujos.test.ts`.

### Archivos que quien entra no puede ver: una sola línea (20-11-2026)

Pedido del dueño, con una captura de otro usuario: al abrir la extensión le
salía un recuadro grande con un párrafo por flujo («sin cambios. Revisión
incompleta (no se pudo leer «SATORI / 04_CONTRATACION_Y_COMPRAS / …»): lo que
no se vio no se marcó como retirado»). La causa: al abrir, se revisan los
archivos de **todos los flujos activos con la cuenta de quien entra**, y ese
usuario no tiene acceso en Trimble a esas carpetas. No cambiaba nada, pero
llenaba la pantalla.

Ahora, cuando en un flujo **lo único** que pasó es que no se pudieron leer o
no aparecieron archivos (casi siempre, carpetas sin acceso), y no hubo nada
nuevo, ese flujo ya no sale en el recuadro. En su lugar hay **una línea**:
«En 4 flujos hay archivos que tu cuenta no puede ver en Trimble: esos no se
revisaron, y no cambia nada. **Ver cuáles**». «Ver cuáles» abre la lista de
esos flujos con las rutas de los archivos. Al pasar el mouse explica que
esos archivos los revisa quien sí los ve (por ejemplo, un administrador)
cuando abre la extensión.

- Si en ese mismo flujo hay una novedad (versión nueva, archivo nuevo,
  retirado o que vuelve), sale en el recuadro como antes.
- Si la revisión se cortó **por tiempo**, también sigue en el recuadro: no es
  un tema de acceso.
- Si solo hay flujos sin acceso, queda la línea delgada de siempre bajo las
  tarjetas, con la frase y «Ver cuáles» al lado.
- No cambia ninguna regla: lo que no se ve no se marca como retirado.

Código: `recorrido.ts` dice si se acabó el tiempo (`porTiempo`);
`revision.ts` devuelve `sinAcceso` y `noLeidos` (rutas) en el resumen;
[`avisoRevision.ts`](lib/flujo-aprobacion/avisoRevision.ts) reparte lo que
va al recuadro y lo que va a la línea; `RevisionCarpetas.tsx` lo muestra.
Pruebas en `revision.test.ts` y `avisoRevision.test.ts`.

### Aprobar o rechazar varios archivos a la vez (26-11-2026, fase 1 de 3)

Pedido del dueño, con capturas del FLUJO-14 «Planos PDF -DWG» (24 archivos):
«al momento de revisar y aprobar tenemos la única opción de hacerlo de manera
individual, necesitamos hacerlo con varios archivos al tiempo, con una opción
de selección múltiple y también hacerlo individual». Es la fase 1 del plan
aprobado (fase 2: «Poner en una carpeta» eligiendo el destino una vez; fase 3:
cada persona ve solo sus flujos). Sin SQL.

- En **Archivos** del panel, cuando hay **dos o más** archivos que te toca
  decidir, cada uno trae una **casilla**, y la casilla de arriba los marca
  todos. Al marcar, aparece una barra: «**N archivos seleccionados** en
  «Revisa»…», un solo **comentario** (obligatorio para rechazar: el mismo
  motivo para todos) y los botones **Aprobar N** y **Rechazar N**. El botón
  **Decidir** de cada archivo sigue igual.
- Si alguno está en su **último paso**, ahí mismo se elige **una vez** qué
  hacer con lo aprobado: «Dejarlas donde están» o el botón **Guardar en
  carpeta** (la misma para todas). Ese botón abre un cuadro flotante igual al
  de «Añadir archivos» (mismos colores): se abre la carpeta y se pulsa
  «Guardar aquí»; una carpeta de solo lectura no se deja usar. Se propone la
  **última carpeta que se usó en ese flujo** (30-11-2026: la barra quedó sin
  los textos de ayuda).
- Cada archivo se revisa como si se decidiera solo: que sea tu turno, que la
  versión no haya cambiado y que nadie haya decidido antes. El que no se puede
  decidir no frena a los demás. Al final sale el resumen («3 archivos pasan al
  paso siguiente. 1 archivo no se pudo decidir») con el motivo de cada uno.
- **Correos:** quien sigue recibe **un solo correo** con la lista de
  archivos. Si se rechazan, cada persona que los subió recibe **un correo con
  los suyos** y el motivo. El botón «Abrir el archivo» del correo de rechazo
  queda solo cuando es un archivo; con varios, cada uno trae su enlace en la
  lista.
- Las copias a la carpeta se hacen **después**, una por una, con el avance en
  pantalla («Copiando 3 de 24…»), para que muchos planos no se corten por
  tiempo. Lo que quede en espera (otro archivo con ese nombre) sale en el
  resumen y en su archivo, con su botón.
- Hasta 100 archivos por vez (lo mismo que admite un flujo).

Código: `decidirVarios` y `mensajeVarios` en
[`decisiones.ts`](lib/flujo-aprobacion/decisiones.ts) (comparte con
`decidir` la parte de cada archivo, `aplicarDecision`), ruta
`/api/flujo-aprobacion/decidir-varios`; `avisosRechazo` en `avisos.ts`
(un aviso por persona que subió); `carpetaParaAprobados` en
`trasladar.ts` (la carpeta se lee una vez); `ultimaCarpeta` en
`traslado.ts`; la barra `DecidirVarios` en `Archivos.tsx`. Pruebas en
`decidirVarios.test.ts` y `traslado.test.ts`.

### Poner varios aprobados en una carpeta eligiéndola una vez (26-11-2026, fase 2 de 3)

Segunda parte del mismo pedido: «al momento de PONER EN UNA CARPETA sea
suficiente con seleccionar una única vez EL DESTINO donde se dirigen los
documentos». Sin SQL ni cambios en el servidor.

- En **Archivos → Todos**, cada versión aprobada que **tú puedes poner en
  una carpeta** (la aprobaste en el último paso, o eres administrador) y que
  todavía no está en una (o cuya copia falló) trae una **casilla**, cuando
  hay dos o más. La casilla de arriba las marca todas.
- Al marcar aparece la barra «**N aprobados seleccionados** para poner en una
  carpeta», con la carpeta propuesta (**la última que se usó en ese flujo**),
  «Cambiar» para elegir otra en el explorador y el botón **Poner N en
  «carpeta»**. Las copias van una por una con el avance en pantalla
  («Copiando 3 de 12…») y al final sale el resumen («Se copiaron 10 de 12 a
  «Obra / Aprobados»») con el motivo de cada uno que no fue.
- Los que **ya están en esa carpeta** no se copian (la copia sería una
  versión nueva del mismo archivo y volvería a revisión): la barra lo avisa
  antes de pulsar.
- Si la carpeta es de **solo lectura** para ti, se detiene en el primero, lo
  dice en la barra y abre el explorador para elegir otra: no intenta los
  demás.
- Si en la carpeta ya hay un archivo con ese nombre que **no llegó por el
  flujo**, ese queda en espera con su botón «Reemplazar ahí», como siempre
  (regla 2: no se reemplaza sin preguntar).
- Las casillas para **decidir** y las de **poner en carpeta** no se mezclan:
  mientras hay marcados de una clase, las otras quedan apagadas. Si en
  pantalla hay de las dos, la línea de ayuda trae «Seleccionar: los N que te
  tocan · los M aprobados por poner en una carpeta».
- El botón «Poner en una carpeta…» de cada archivo sigue igual.

Código: `esperaCarpeta`, `copiarUnoPorUno` y `textoCopias` en
[`copias.ts`](lib/flujo-aprobacion/copias.ts) (el mismo bucle de copias que
usa «Aprobar N» de la fase 1; se detiene si la carpeta se rechaza para todos
o la sesión venció); la barra `PonerVarios` en `Archivos.tsx`, que llama la
ruta de siempre (`trasladar`) por cada archivo. Pruebas en `copias.test.ts`.

### Cada persona ve solo sus flujos (26-11-2026, fase 3 de 3)

Tercera parte del pedido: «que los flujos solo las puedan visualizar los
implicados o los responsables "el que realiza, y los responsables de cada
paso", y solo quien tenga el rol de administrador en trimble del proyecto pueda
ver todos los flujos». A la pregunta de si quien subió archivos también lo ve,
el dueño respondió «Sí, también». Sin SQL.

- Los **administradores del proyecto en Trimble** ven todos los flujos.
- Los demás ven solo los flujos donde participan: los que **crearon**
  («Realiza»), donde son **responsables de un paso** (la persona, o un miembro
  del grupo responsable), donde **subieron un archivo** (o una versión más
  nueva), y donde ya **firmaron** un archivo o pusieron una versión aprobada en
  una carpeta.
- Se aplica en el servidor: la lista y el tablero, los archivos, el
  historial, los comentarios, la trazabilidad y su PDF, y «Revisar ahora». Si
  alguien pide un flujo que no es suyo, recibe «Este flujo no es tuyo…». La
  revisión al abrir la extensión recorre solo los flujos que ve esa persona.
- Debajo de la lista, quien no es administrador lee «Ves los flujos donde
  participas…»; si no tiene ninguno, la lista le explica cuáles le
  aparecerán.
- Lo demás no cambia: cualquier miembro crea un flujo; decide solo el
  responsable del paso; editar sigue siendo de quien lo creó o de un
  administrador.

Código: `veFlujo`, `idsVisibles`, `flujosVisibles` y `exigirVisible` en
[`visibilidad.ts`](lib/flujo-aprobacion/visibilidad.ts) (los grupos se
preguntan a Trimble una sola vez); se usan en `estado`, `historial`,
`trazabilidad`, `comentarios`/`comentar` (`service.ts`) y en
`revisarFlujo`/`listarArchivos` (`revision.ts`). Pruebas en
`visibilidad.test.ts`.

### Nuevo diseño, fase 1 de 7: base de diseño (04-12-2026)

Primera fase del plan de rediseño (las maquetas están en `docs/mock-flujos/`).
Casi no se nota: cambia la apariencia, no lo que hace la extensión.

- **Colores de Trimble Modus** (decisión del dueño): azul principal
  `#0063A3`, verde de aprobar `#1E8A44`, rojo de rechazar `#DA212C`.
  Solo valen dentro de Flujos documentales; las demás extensiones siguen
  igual.
- **Botones**: principal (azul: Nuevo, Decidir, Poner en carpeta, Enviar,
  Reactivar, Consultar), secundario (borde gris), aprobar (verde), rechazar
  (rojo) y enlace, con el mismo tamaño en todas partes y un contorno azul al
  llegar con el teclado.
- **Etiquetas de estado** iguales en la lista y en los archivos: Por revisar
  (gris), Por aprobar (azul claro), Aprobado (verde), Rechazado (rojo),
  Versión nueva (amarillo) y retirado o sin archivos (gris oscuro).
- Quedan listas, para las fases siguientes, las piezas de **círculos de
  pasos**, cuadro flotante (Esc cierra solo el de encima y Tab no se sale de
  él), panel lateral y la vista de «cargando / vacío / error con Reintentar».

Código: colores y piezas en
[`components/flujo-aprobacion/ui/`](components/flujo-aprobacion/ui/)
(`ui.module.css`, con los colores en la clase `raiz` de la pantalla; e
`index.tsx`: `Boton`, `claseBoton`, `Chip`, `Marca`, `Pasos`,
`Modal`, `PanelLateral`, `VistaEstado`); el color de cada estado en
[`tonos.ts`](lib/flujo-aprobacion/tonos.ts) (pruebas en `tonos.test.ts`).
Sin SQL.

### Nuevo diseño, fase 2 de 7: pestañas y tarjetas (04-12-2026)

- Arriba de la lista hay tres **pestañas**:
  - **Mis pendientes**: los flujos abiertos con archivos que esperan tu paso.
    Su número (en azul) son los archivos que te esperan. Es la que abre la
    extensión cuando algo te espera; si no, abre en «Todos los flujos».
  - **Todos los flujos**: todos los que ves (los administradores, todos los
    del proyecto), también los cerrados.
  - **Cerrados**: los cerrados por su última decisión (todo aprobado) y los
    desactivados.
- Las pestañas reemplazan el botón «Tienes N archivos por revisar» y la
  casilla «Tengo por revisar». El botón del correo que lleva a «lo que te
  toca» abre «Mis pendientes».
- Las **4 tarjetas** son más compactas (número a la derecha) y cuentan solo
  dentro de la pestaña abierta. Al pulsarlas siguen mostrando «lo tuyo» en ese
  estado, como desde el 12-11-2026; al cambiar de pestaña se quita la tarjeta
  elegida.
- El botón «Nuevo» dice **«+ Nuevo flujo»**.
- En el panel angosto (400 px) la pantalla ya no se sale de lado: las
  pestañas se desplazan de lado y la tabla se desplaza dentro de su caja.

Código: `lib/flujo-aprobacion/vistas.ts` (`filasDeVista`, `cuentaVistas`,
`vistaInicial`, `esCerrado`; pruebas en `vistas.test.ts`) y la pieza
`Pestanas` en `components/flujo-aprobacion/ui/`. Sin SQL.

### Nuevo diseño, fase 3 de 7: la lista de flujos (04-12-2026)

- Columnas nuevas: **Código / Hito** (con el número de archivos y el aviso de
  versión nueva debajo), **Avance de pasos**, **Mis tareas**, **Vencimiento**
  y **Estado**.
- **Avance de pasos**: un círculo por paso.
  - Verde con ✓: todos los archivos ya pasaron ese paso (o están aprobados).
  - Azul: hay archivos esperando ahí.
  - Rojo con ✕: hay un archivo rechazado en ese paso.
  - Gris: todavía no llega nadie.
  - Al pasar el mouse sobre un paso sale su responsable (por eso ya no hay
    columna «Responsables»).
- **Mis tareas**: cuántos archivos esperan tu revisión o aprobación (en azul).
- **Vencimiento**: la fecha DD-MM-AAAA y, si hay archivos esperando, el aviso
  **«Vencido»** (rojo), **«Vence hoy»** o **«Mañana»** (amarillo).
- En el **panel angosto** (menos de 768 px) la tabla se vuelve **tarjetas una
  debajo de otra**: código y título, tus tareas, los pasos (solo con el nombre
  del paso actual), el estado y el vencimiento. El ⋮ de cada flujo sigue ahí.

Código: `avanceFlujo` y `avisoVence` en
[`lista.ts`](lib/flujo-aprobacion/lista.ts) (la fila trae `avance`; pruebas
en `avance.test.ts`); tabla y tarjetas en `ListaFlujos.tsx`, con el cambio
de una a otra por CSS (`soloTabla` / `soloTarjetas` en `ui.module.css`).
Sin SQL.

### Nuevo diseño, fase 4 de 7: panel del flujo con pestañas (04-12-2026)

- Arriba del panel, siempre a la vista: código y título, estado, los **pasos
  en círculos** (el responsable sale al pasar el mouse), la fecha de
  vencimiento, cuántos archivos hay y la descripción resaltada. Si un paso no
  tiene responsable, se avisa en rojo debajo de los pasos.
- «Más datos del flujo» (se despliega): quién realiza, la lista de pasos con
  sus responsables, la carpeta destino de flujos anteriores, quién lo creó, lo
  modificó y la última revisión de archivos.
- Debajo, **pestañas**: **Archivos** (con su número; en azul los que te
  tocan), **Historial**, **Permisos** y **Comentarios**.
  - «Permisos» (los permisos de Trimble de las carpetas, solo lectura) se ve
    solo para quien creó el flujo y para los administradores.
  - Al pasar a otra pestaña y volver a Archivos, las casillas marcadas y el
    cuadro de decisión siguen como estaban.
- En pantallas de **menos de 768 px** el panel ocupa todo el ancho y se cierra
  con **«← Volver»** en lugar de la ✕.

Código: `PanelFlujo.tsx` (las pestañas usan `Pestanas` de `ui/`);
`pestanasPanel` en [`vistas.ts`](lib/flujo-aprobacion/vistas.ts) decide si
sale «Permisos» (prueba en `vistas.test.ts`). Sin SQL.

### Nuevo diseño, fase 5 de 7: un solo cuadro de decisión (04-12-2026)

- «Decidir» en un archivo y «Decidir N…» en la barra de los marcados abren el
  **mismo cuadro flotante**:
  - arriba, el interruptor **Aprobar / Rechazar** (verde o rojo);
  - con varios, la lista de archivos con su paso y su versión «(fija)»; con
    uno, la versión, el paso, «Ábrela en Trimble» y los avisos de siempre
    (versión más nueva, «tú subiste esta versión»);
  - en el último paso: «Dejar en la ubicación actual» o «Copiar a una
    carpeta» (se propone la última usada; «Cambiar carpeta» abre el
    explorador flotante);
  - un comentario (opcional al aprobar) o motivo (obligatorio al rechazar)
    para todos;
  - abajo, «Cancelar» y «Aprobar N y copiar» / «Rechazar N».
- Mientras copia se ve «Copiando 2 de 3: …» con una barra de avance.
- **Pausa ante un archivo que ya existe:** si en la carpeta ya hay un archivo
  con ese nombre que no llegó por el flujo, la copia **se detiene** y
  pregunta:
  - **«Crear nueva versión»**: la aprobada queda encima; la otra sigue en el
    historial de versiones de Trimble.
  - **«Omitir»**: no se toca nada; en la fila del archivo queda «Reemplazar
    ahí» para hacerlo después.
  - Con varios archivos, «Hacer lo mismo con los siguientes que choquen»
    evita repetir la pregunta.
- Antes, el archivo que chocaba quedaba en espera y había que buscarlo en la
  lista; ahora se pregunta en el momento (regla 2: nada se sobrescribe sin
  mostrarlo).

Código: [`DecidirCuadro.tsx`](components/flujo-aprobacion/DecidirCuadro.tsx)
(reemplaza `Decision` y `DecidirVarios` de `Archivos.tsx`); la pausa es
el parámetro `pausa` de `copiarUnoPorUno` en
[`copias.ts`](lib/flujo-aprobacion/copias.ts) (prueba en
`copias.test.ts`). Un archivo se decide con `decidir` (el servidor copia)
y, si choca, se pregunta y se usa `traslado("reemplazar")` con la versión
vista ahí; varios, con `decidirVarios` y una copia por archivo. Sin cambios
en el servidor. Sin SQL.

### Nuevo diseño, fase 6 de 7: un solo explorador flotante (04-12-2026)

- «+ Agregar archivos» (formulario del flujo), «Copiar a una carpeta» (cuadro
  de decisión) y «Poner en una carpeta…» / «Poner N en una carpeta» (pestaña
  Archivos) usan **el mismo explorador flotante**, de una columna como el de
  Trimble: ruta de carpetas arriba, carpetas que se abren con un clic y los
  archivos.
- **Filtro por tipo** al agregar archivos: PDF, Planos CAD, Modelos,
  Imágenes, Office u Otros (solo los tipos que hay en la carpeta). Las
  carpetas siempre se ven; abajo se avisa cuántos archivos oculta el filtro.
  «Marcar todos» marca solo los que se ven.
- Los archivos que ya están en el flujo salen con **«Ya añadido»** y no se
  pueden marcar otra vez.
- Al elegir carpeta: una carpeta de solo lectura no se puede usar («Solo
  tienes lectura aquí: abre otra carpeta»).
- Se quitó el explorador que se abría dentro de la fila del archivo.
- Arreglos:
  - **Esc** en el explorador cierra solo el explorador, no el cuadro de
    decisión que está detrás.
  - El cursor ya no salta al primer botón del cuadro mientras se escribe el
    comentario (venía de la fase 1).

Código: `ElegirArchivos.tsx` (un `Explorador` interno sobre el `Modal` de
`ui/`, con `ElegirArchivos` y `ElegirCarpetaFlotante`); `LineaCarpeta`
en `Archivos.tsx`; el filtro en
[`explorador.ts`](lib/flujo-aprobacion/explorador.ts) (pruebas en
`explorador.test.ts`). Sin SQL.

### Nuevo diseño, fase 7 de 7: formulario, accesibilidad y cierre (04-12-2026)

- **Formulario de crear o editar** con el diseño nuevo:
  - el cursor empieza en «Título»; descripción y fecha dicen «(opcional)»;
  - **Archivos** en lista, con el contador **«N/100»** y la versión de cada
    uno: «v3 (fija)» para los que ya están en el flujo y «(se fija al
    guardar)» para los recién agregados; ✕ quita uno;
  - **Pasos numerados** (1 Realiza, 2…, el último aprueba), cada uno con su
    nombre, su responsable (el borde se pone ámbar si falta) y los botones
    ↑ ↓ ✕;
  - Esc, ✕ o Cancelar con cambios preguntan «¿Cerrar sin guardar?».
- **Accesibilidad**:
  - Contraste: el verde de «aprobado», el rojo de «rechazado» y el gris de
    los textos secundarios se oscurecieron un poco para llegar a 4,5:1 (lo
    mínimo recomendado para texto pequeño); los botones verde y rojo
    también.
  - Teclado: las filas de la lista se abren con Enter o Espacio; las
    pestañas se recorren con ← → (Tab entra solo a la abierta); cada cuadro
    flotante pone el cursor adentro al abrir, lo mantiene adentro con Tab y
    lo devuelve al cerrar; Esc cierra solo el cuadro de encima.
  - Lectores de pantalla: cada cuadro se anuncia con su título; los botones
    de solo ícono (↑ ↓ ✕) dicen qué paso o archivo mueven o quitan.
- La ventana «Trazabilidad de todos los flujos» usa el mismo cuadro
  flotante.

Con esto termina el rediseño en 7 fases. Código: `EditorFlujo.tsx` (sobre el
`Modal` de `ui/`; recibe `versiones` desde la app), `ui/index.tsx`
(`data-enfocar`, `aria-labelledby`, flechas en `Pestanas`),
`ui.module.css` (tonos y `.filaFlujo:focus-visible`). Sin SQL.

### Ajuste del 04-12-2026: sin pestaña Permisos y avance de pasos de flujos editados

- El panel del flujo ya no muestra la pestaña **Permisos** (pedido del dueño).
  El código (`Permisos.tsx`, la ruta `permisos`) se conserva por si se
  quiere volver a mostrar.
- **Avance de pasos de un flujo editado**: cada archivo guarda los pasos con
  que entró al flujo; si después se editan los pasos del flujo, los archivos
  que ya estaban siguen con los suyos. La lista dibujaba los pasos nuevos del
  flujo y por eso FLUJO-13 mostraba «Aprueba» en verde aunque su archivo se
  rechazó en «Revisa» (un paso que el flujo ya no tiene). Ahora, cuando todos
  los archivos tienen los mismos pasos, la lista dibuja esos; si no, los del
  flujo, y cada archivo se ubica por el paso que tiene (un paso que el archivo
  no tiene no se da por hecho). Código: `avanceFlujo` en
  `lib/flujo-aprobacion/lista.ts` (pruebas en `avance.test.ts`). Sin SQL.

### Guía rápida

1. Instale la extensión con
   `https://trimble-docs.vercel.app/manifest-flujo-aprobacion.json` y ejecute
   `supabase/flujo-aprobacion.sql` en Supabase (una vez; se puede repetir).
2. **+ Nuevo flujo** (cualquier miembro del proyecto): título o hito,
   **+ Agregar archivos** (explorador flotante: varios a la vez, de distintas
   carpetas, con filtro por tipo), los pasos numerados (por ejemplo Revisa →
   Aprueba) con **su responsable** y, si quiere, fecha de vencimiento y
   descripción. Cada archivo queda fijo en la versión que tiene al guardar
   («v3 (fija)»). **Guardar**: los archivos quedan pendientes,
   el responsable del primer paso recibe el correo de aviso y el flujo queda
   abierto en el panel de la derecha.
3. El panel del flujo tiene tres pestañas: **Archivos**, **Historial** y
   **Comentarios** (la de Permisos se quitó el 04-12-2026). Revise en Trimble
   que cada responsable tenga acceso a la carpeta de los archivos.
4. Cada flujo revisa la versión que tenía cada archivo al guardarlo. Si los
   modeladores suben una versión nueva, al abrir la extensión (o con **Revisar
   ahora**) el archivo muestra el aviso «Hay una versión más nueva en
   Trimble», pero el flujo sigue con la suya. Para revisarla, quien creó el
   flujo pulsa **«Reactivar el flujo…»**. Un archivo nuevo se agrega editando
   el flujo (mientras no esté todo aprobado).
5. Cada responsable abre la pestaña **«Mis pendientes»**, abre el flujo y
   en **Archivos → Me toca → Decidir** se abre el cuadro de decisión: abre el
   archivo en Trimble, elige **Aprobar** (comentario opcional) o **Rechazar**
   (con el motivo). Para decidir **varios a la vez**, marca sus casillas (o la
   de arriba, para todos) y pulsa **Decidir N…**: es el mismo cuadro.
6. Al aprobar el último paso, el responsable elige **Dejar en la ubicación
   actual** o **Copiar a una carpeta** (se propone la última usada; solo
   carpetas donde Trimble le deje subir archivos). Si en esa carpeta ya hay
   un archivo con ese nombre que no llegó por el flujo, la copia **se pausa**
   y pregunta **Crear nueva versión** u **Omitir**. Si después la quiere
   poner en una carpeta, usa **«Poner en una carpeta…»** en el archivo, o
   marca **varios aprobados** en **Archivos → Todos** y los pone juntos
   eligiendo la carpeta una vez. Si una copia falla, el archivo lo dice y
   quien aprobó o un administrador lo resuelve. (En los flujos de antes con carpeta destino, la versión aprobada
   pasa sola a esa carpeta.)
7. Un rechazado: quien lo subió ve el motivo en **Archivos → Subidos por
   mí**, corrige y sube la versión nueva con el mismo nombre en la misma
   carpeta. Esa versión aparece como aviso en el archivo; entra al flujo
   cuando quien lo creó pulsa «Reactivar el flujo…». Cada aviso llega por
   correo (los flujos no crean tareas en Trimble).
8. La lista muestra el **avance de pasos** (círculos), **Mis tareas**, el
   **vencimiento** (con «Vencido», «Vence hoy» o «Mañana») y el **Estado**
   (Por revisar, Por aprobar, Aprobado en verde, Rechazado en rojo); los
   cerrados y desactivados están en la pestaña **Cerrados**. Cuando **todos sus archivos quedan
   aprobados** (la última decisión) el flujo queda **cerrado**: ya no se
   edita, activa ni desactiva. Antes se puede editar, por ejemplo para cambiar
   un responsable.
9. **Trazabilidad**: ⬇ en el panel (un flujo) o **⋮ → Exportar trazabilidad**
   (todos, con filtros). Los comentarios del flujo quedan en su panel.

### Protocolo de prueba en Trimble real

En un proyecto de pruebas, con dos usuarios (A administra, B modela) y un grupo
de Trimble con al menos un miembro (actualizado el 19-11-2026: fases A y B,
flujo cerrado con la última decisión, versión fija, reactivar, sin tareas de
Trimble):

1. B (que no es administrador) sube un `.rvt` y un `.pdf`, y crea un flujo
   «Prueba flujo» marcando los dos archivos, con dos pasos: Revisa = el
   **grupo**, Aprueba = A. Al guardar deben quedar 2 archivos pendientes, **un
   correo a cada miembro del grupo** y **ninguna tarea nueva en ToDo de
   Trimble**.
2. Otro miembro que no creó el flujo no ve «Editar»; A (administrador) sí.
   B revisa los permisos de Trimble desde el ⋮. Antes de que nadie decida, B
   quita un archivo del flujo (queda **Retirado**, sin borrarse en Trimble) y
   lo vuelve a marcar. La columna Estado dice **Por revisar**.
3. Un miembro del grupo aprueba el `.rvt` (pasa a Aprueba; correo para A) y
   rechaza el `.pdf` con motivo (correo para B con el motivo). El historial
   no tiene líneas de tareas de Trimble, y el flujo **sigue abierto**: B
   todavía ve Editar.
4. A aprueba el `.rvt` eligiendo **Ponerla también en una carpeta**:
   primero prueba la carpeta del propio archivo y una de solo lectura (deben
   rechazarse sin aprobar nada); luego una carpeta vacía donde tenga acceso
   completo: el `.rvt` debe aparecer ahí como **versión 1** y abrirse en el
   visor sin «Conversión en curso».
5. B sube la versión corregida del `.pdf` con el mismo nombre: al abrir la
   extensión el `.pdf` sigue **Rechazado, versión 1**, con el aviso «Hay una
   versión más nueva en Trimble: versión 2…», y no llega correo. Un miembro que
   no creó el flujo no ve «Reactivar el flujo…»; B (que lo creó) sí: lo pulsa,
   confirma y el `.pdf` queda **Nueva versión pendiente, versión 2** desde
   Revisa, con correo para el grupo, y el historial dice «Reactivó…». B mueve el `.rvt` a otra carpeta: el flujo
   lo sigue (solo cambia la ruta).
6. B sube una versión nueva del `.rvt` (ya aprobado): sigue **Aprobado,
   versión 1**, con el aviso; «Ver la versión 2» abre la 2 en el visor; la
   lista dice «Versión nueva en Trimble» y el Estado no cambia. La copia que
   quedó en la carpeta del paso 4 sigue siendo la versión 1.
7. Otro flujo con un archivo pendiente: B sube una versión nueva antes de que
   A decida. En **Decidir** sale el aviso; A aprueba y el mensaje dice «Ojo:
   en Trimble ya existe la versión N». Luego A usa **«Poner en una
   carpeta…»** con una carpeta donde subió a mano un archivo con el mismo
   nombre: debe quedar «En «carpeta» hay otro archivo con ese nombre» hasta
   que pulse «Reemplazar ahí», y lo copiado debe ser la versión aprobada, no
   la nueva.
8. B pone el `.rvt` también en otro flujo activo: debe dejarlo, y cada flujo
   lleva su propia revisión (lo que se decide en uno no cambia el otro).
   Mientras el `.pdf` corregido espera, «Prueba flujo» sigue abierto (B y A
   ven Editar). Cuando el grupo y A aprueban el `.pdf` (el último archivo),
   ni B ni A ven Editar, Activar ni Desactivar, y la etiqueta «Cerrado» dice
   «Flujo cerrado desde la última decisión (fecha, de A)».
9. Trazabilidad: exportar el PDF general y el de un archivo; revisar que
   estén quién subió, quién revisó, decisiones con fecha, motivos, qué carpeta
   eligió el responsable y quién copió la versión ahí.

## Inspección 360° (visor 3D)

Primera etapa de Inspección 360° según el plan del dueño (aprobado el 26-11-2026; el plan
no está en el repositorio público). Muestra en el visor 3D los **puntos donde se toman las fotos 360°**; al hacer
clic en un punto, el panel muestra sus datos y **sus fotos por fecha**, de la más nueva a la
más vieja, con un visor 360 en el panel y a pantalla completa.

**Cómo se usa**

1. Un administrador del proyecto abre el panel **Inspección 360°** del visor y en **⚙** fija el
   **código del proyecto** (2 a 6 letras, por ejemplo `MAL`) y, si quiere, los **editores**
   (personas que, además de los administradores, crean puntos y suben fotos).
2. **+ Nuevo punto**: clic en el piso del modelo donde va el trípode (un clic en un muro se
   rechaza). Se escriben torre, piso, unidad, espacio, zona, altura del trípode (1,50 m) y una
   referencia física. El código se arma solo (`MAL-TR1-P05-APT501-C01`, el número sigue al
   último de esa unidad) y **nunca se reutiliza**.
3. El punto aparece como **ícono** a la altura del trípode (azul con fotos, gris sin fotos,
   naranja el elegido). Clic en el ícono (o en la lista) abre su ficha: arriba el código, la línea
   «TR1 · P04 · APTO03 · Sala-comedor · trípode 1.50 m» y los botones **Ir al punto** (pone la cámara del
   visor en el trípode), **Subir foto 360**, **✎ Editar** y **ⓘ Datos** (despliega zona, referencia,
   coordenadas en m del marco del visor, altura, rumbo y quién lo creó). Debajo, **tres pestañas**
   (08-12-2026, pedido del dueño: no amontonar tanto en el menú; `FichaPunto.tsx`, reglas en
   `lib/inspeccion-360/ficha.ts`):
   **La foto 360 se ve en las tres pestañas** (09-12-2026, pedido del dueño): va debajo de las pestañas,
   no dentro de una. Al abrir el punto se carga sola la **foto más reciente** (llegando caminando desde
   otro punto, la fecha más cercana a la de donde vino). En los lados de la foto, **‹** pasa a la fecha
   anterior y **›** a la siguiente (las anuladas y las que se están subiendo se saltan; en los extremos la
   flecha queda apagada), y arriba un rótulo dice la fecha y hora y «2 de 4». Con la comparación de fechas
   abierta, lo que se ve debajo de las pestañas es la comparación; con la foto cerrada, un aviso con «Ver
   la foto del DD-MM-AAAA». Al terminar de subir una foto, se abre esa. Reglas `fotoMasReciente`,
   `fotoVecina` y `posicionFoto` en `lib/inspeccion-360/ficha.ts`.
   - **360° y Mapa**: el mapa del piso, la calibración del rumbo, «Pantalla completa», «Cerrar foto»,
     «Elementos en la foto», «Vistas para la IA», la comparación de fechas y las **fotos por fecha**.
     «🤖 Analizar con IA →» lleva a la pestaña de elementos.
   - **Elementos (IA)** (con el número de elementos; en violeta si hay propuestas de la IA por revisar):
     los elementos del modelo del punto con su lista abierta y, debajo, el **análisis con IA** de la foto
     abierta (si no hay foto abierta, un aviso con «Ver la foto del DD-MM-AAAA»). Un clic en un elemento del modelo 3D
     abre esta pestaña (no mientras se calibra el rumbo o el plano del piso con clics en el modelo).
     **Miniatura por familia** (fase 2, 09-12-2026): cada elemento de la lista lleva a la izquierda un dibujo
     pequeño de su familia (muro, partición liviana, fachada de vidrio, losa, columna, viga, puerta, ventana,
     mueble, escalera, rampa, baranda, cubierta, enchape, zapata, pilote, placa, perfil, tubería, ducto,
     bandeja, aparato sanitario, luminaria, rejilla u «otro»), y debajo del nombre el tipo y la distancia al
     trípode («Partición liviana · a 1,8 m del trípode»). La familia sale de la clase IFC y, cuando no
     alcanza, de palabras del nombre: un IFCWALL con «tabique», «partición», «drywall» o «yeso» es partición
     liviana, con «cortina» o «vidrio» es fachada; un elemento genérico (proxy) con «mueble», «mesón»,
     «puerta», «lavamanos»… toma esa familia (`familiaDe` en `lib/inspeccion-360/familias.ts`, dibujos SVG en
     `MiniFamilia.tsx`). No se guarda nada ni se descarga ninguna imagen. El grupo «Muro» se llama ahora
     «Muros y particiones».
   - **Acciones** (en naranja, cuántas están abiertas o en proceso; en gris, cuántas hay si todas están
     cerradas): «＋ Nueva acción en la foto» (abre la más reciente si no hay ninguna abierta y espera el
     clic en la foto de arriba, sin cambiar de pestaña), filtros Todas / Abiertas / En proceso / Cerradas y cada acción con su tipo, prioridad,
     oficio, destinatario, vencimiento (DD-MM-AAAA, «vencida» en rojo) y la fecha de la foto donde se
     marcó; las cerradas al final. **👁 Ver en la foto** gira la foto de arriba hasta el pin (abre la de esa
     acción si no hay ninguna abierta), sin cambiar de pestaña; **Abrir** además abre su formulario sobre la foto (el formulario sigue
     sobre la foto, como antes). «Ver en la lista del proyecto →» abre la lista filtrada por el punto.
   Las tres pestañas quedan montadas aunque estén ocultas: la foto no se vuelve a descargar ni el análisis
   se pierde al cambiar de pestaña. El siguiente punto abre en la última pestaña usada; llegando
   caminando desde otra foto o desde la lista de acciones abre en «360° y Mapa».
4. **Subir foto 360**: se elige el JPG equirrectangular (2:1, hasta 60 MB). El panel lee de la
   foto su tamaño y la **fecha de la cámara** (o propone la del archivo), hace la miniatura,
   y la persona confirma fecha, hora y observaciones. La foto queda en el CDE en
   `Inspección 360/TR1/P04/APTO03/2026-11-28_LAB-TR1-P04-APTO03-C01.jpg`: carpeta raíz, torre,
   piso y unidad, sin carpeta por punto (estructura del dueño del 07-12-2026). La fecha AAAA-MM-DD va
   primero y solo en el nombre, para que la carpeta de la unidad ordene por fecha; en pantalla
   DD-MM-AAAA. Si el punto ya tiene foto ese día, la siguiente lleva `_2`, `_3`… (nunca se
   sobrescribe). Las fotos subidas antes del 07-12-2026 quedaron en la estructura anterior
   (`…/APT501/C01/MAL-TR1-P05-APT501-C01_20261126-0930_360.jpg`) y abren igual hasta que se reorganizan.
   **Fotos antiguas** (fase 3b, 07-12-2026, solo administradores): ⚙ › «3. Fotos antiguas» lista cada foto
   de la estructura anterior con su **de → a** (la carpeta antigua sale del código del nombre viejo, aunque el
   piso se haya renombrado después). «⇄ Reorganizar las N fotos» las copia una por una: el servidor baja la
   foto de Trimble (comprueba tamaño y que sea JPG), la sube a la carpeta de su unidad con el nombre nuevo y
   la ficha pasa a abrir la copia; también la de una captura anulada (sigue anulada). Las del mismo punto y
   día toman `_2`, `_3`… en el orden en que se tomaron, después de los nombres ya usados. **La original no se
   borra**: al terminar, la pantalla lista las carpetas `C01`, `C02`… que ya no se usan, para borrarlas a
   mano en Trimble cuando se compruebe que las fotos abren (una carpeta con alguna foto sin copiar no se
   lista). Un reintento no duplica: si ya hay un archivo con ese nombre y es la misma foto, byte por byte (un
   intento anterior), solo se registra; si es otro archivo, no se toca y se avisa. Avance y «Reintentar las
   que fallaron». Rutas `GET /api/inspeccion-360/fotos/antiguas` y `POST /api/inspeccion-360/fotos/[id]/reorganizar`
   (`fotosAntiguas` y `reorganizarFoto` en `service.ts`; el plan en `lib/inspeccion-360/reorganizar.ts`).
   Sin SQL nuevo.
   **Planos en Trimble** (fase 2, 07-12-2026): al guardar un plano nuevo de un piso (archivo, vista del
   visor o desde el modelo), se copia también a `Inspección 360/_Configuracion_y_Planos/TR1-P04_plano-calibrado.jpg`
   (un archivo por piso; un plano posterior entra como **versión nueva** del mismo archivo y Trimble guarda
   las anteriores; un plano ya reemplazado no se copia). El mapa sigue leyendo el plano desde Supabase. Si la
   copia falla, el plano queda guardado y la ventana del plano avisa con «Reintentar copia» o «Cerrar»; si
   sale bien, la lista de ⚙ › Planos de los pisos dice dónde quedó. Recalibrar sin cambiar la imagen no vuelve
   a copiar. Ruta `POST /api/inspeccion-360/planos/[id]/cde` (`copiarPlanoACde` en `service.ts`).
   **Planos que faltan** (fase 3a, 07-12-2026): en ⚙ › Planos de los pisos, «⇪ Copiar a Trimble los planos
   que faltan (N)» copia uno por uno los planos vigentes guardados antes de la fase 2 (`?soloSiFalta=1`: si el
   archivo del piso ya está en `_Configuracion_y_Planos` no se toca, no se duplica). Muestra el avance y el
   resultado por piso (copiado, ya estaba, o el error) con «Reintentar los que fallaron».
5. **Fotos por fecha**: clic en una fecha la descarga (desde el CDE, a través del servidor) y
   la muestra en el visor 360; **Pantalla completa ↗** la abre en una pestaña propia. Arriba a
   la derecha de esa pestaña, **Fecha · DD-MM-AAAA HH:MM ▼** despliega las fotos del punto
   (miniatura, fecha e inspector; la anulada solo si es la que está en pantalla): al elegir
   una, el panel la descarga (con el avance en la pestaña) y la abre en los dos lados,
   mirando hacia el mismo lado.
6. **Comparar fechas ⇆** (cuando el punto tiene dos o más fotos en el CDE, sin contar las
   anuladas): muestra las dos fotos una encima de la otra, «antes» a la izquierda y «después»
   a la derecha de una **barra vertical** que se arrastra hacia los lados (o con las flechas
   del teclado). Empieza con las dos fechas más recientes; cada lista solo deja elegir una
   fecha «antes» más vieja que «después». Al mover o acercar una foto, la otra se mueve igual.
   Si la cámara quedó mirando hacia otro lado ese día, un editor (o administrador) elige en
   **Alinear** la foto «Antes» o «Después», la gira (−5°, −1°, barra, +1°, +5°) hasta que
   coincida y pulsa **Guardar alineación**: el giro queda **en la base, por foto**, con quién
   y cuándo, y **todas las personas del proyecto** ven esas fotos ya alineadas (también al
   ver una sola fecha y a pantalla completa). **Deshacer** vuelve al giro guardado. Si otra
   persona guardó otro giro mientras tanto, no se pisa: sale su valor y su nombre para
   revisar. Quien no es editor ve las fotos alineadas, sin los controles. Un giro que haya
   quedado en el navegador con la primera versión (26-11-2026) se carga como «sin guardar»
   para que un editor lo guarde. **Pantalla completa ↗** abre la comparación en una pestaña
   propia con la misma barra, la misma vista y los mismos giros (también los que estaban sin
   guardar), y con los mismos controles de **Alinear** y **Guardar alineación** en la parte
   inferior. Esa pestaña no tiene sesión de Trimble: le pide al panel que la abrió que guarde,
   así que el panel debe seguir abierto; si ya no está, el giro queda «sin guardar» y el
   aviso pide guardarlo desde el panel. En esa pestaña las etiquetas **Antes · fecha ▼** y
   **Después · fecha ▼** despliegan las fotos del punto (miniatura, fecha e inspector) para
   comparar otra fecha sin volver al panel: la misma regla de las listas del panel deja en
   gris, con el motivo, las fechas que no pueden ir en ese lado. El panel descarga la foto
   elegida y se la pasa a la pestaña con su giro guardado (el avance se ve sobre las fotos);
   la comparación del panel no cambia.
7. **Recorrido entre puntos**: en la foto de un punto aparecen, como **círculos naranjas sobre
   el piso** donde estuvo su trípode, los puntos vecinos activos, con fotos, de la misma torre
   y piso y a menos de 20 m (al pasar el ratón: código, espacio y distancia). Clic en un
   círculo abre ese punto (su ficha en el panel, su ícono naranja en el modelo) en la **fecha
   más cercana** a la de la foto de donde viene, **mirando hacia el mismo lado del modelo**.
   **← Volver a …** regresa al punto anterior, y desde allí se puede volver otra vez. Funciona
   igual en **pantalla completa**: la pestaña le pide al panel que cambie de punto y el panel
   le manda la foto nueva (el panel debe seguir abierto).
   Para dibujar los vecinos hace falta el **rumbo** del punto (hacia dónde mira la foto en el
   modelo), una vez por punto: un editor pulsa **Calibrar rumbo** con la foto abierta, hace
   clic en la foto sobre un elemento que también esté en el modelo (canto de una puerta,
   columna, esquina de un muro) y luego clic en ese mismo elemento en el modelo 3D. El panel
   muestra el rumbo calculado y los vecinos ya dibujados con él para revisarlo, y se guarda
   con **Guardar rumbo** (en `rumbo_grados` del punto, para todos; con control de versión).
   Como todas las fechas de un punto quedan alineadas entre sí con el giro, un rumbo sirve
   para todas. **Ir al punto** también usa el rumbo: el modelo mira hacia donde mira la foto.
   **🗺 Mapa del piso** (01-12-2026): debajo de la foto (y de la comparación) del panel, y
   abajo al centro de la foto y de la comparación en **pantalla completa**, un plano del piso visto desde arriba (losas en gris
   claro, muros en gris oscuro, cortados a 1,2 m sobre el piso, leídos de los modelos cargados en
   el visor) con todos los puntos activos de la misma torre y piso: naranja el punto actual,
   azul los que tienen fotos (clic para ir, igual que en los círculos de la foto, sin el límite
   de 20 m) y gris los que no tienen. El **radar** (cono azul) muestra hacia dónde mira la foto
   y qué tan abierto se ve, y gira al mover la foto; necesita el rumbo calibrado. **+** agranda
   el mapa y **×** lo oculta. En pantalla completa el mapa es pequeño (150 px), con 50 % de
   transparencia (casi opaco con el ratón encima) y se **mueve arrastrando su barra** a cualquier
   sitio de la ventana; el navegador recuerda dónde se dejó (02-12-2026). En la pestaña de una comparación, un clic en un punto lo abre en
   el panel y la pestaña sigue con la comparación.
   **Configuración inicial: planos de los pisos** (aprobada el 01-12-2026): **⚙** abre la
   configuración en dos pasos: **1. Proyecto y editores** (administradores) y **2. Planos de los
   pisos** (administradores y editores). El paso 2 lista cada torre y piso (los que tienen puntos,
   los que tienen plano y los que se agregan con **+ Agregar piso**, aunque todavía no tengan
   puntos) con la miniatura del plano y su estado: *Sin plano*, *Sin calibrar* o *Calibrado ✓*.
   Un plano se puede guardar sin calibrar y calibrarlo después. Se calibra **con dos sitios del
   modelo 3D** (clic en el plano y luego en el mismo sitio del modelo, dos veces: esquinas de
   muros, columnas), que sirve aunque el piso no tenga puntos, o **con dos puntos de captura** de
   la torre. Si un piso con puntos no tiene plano calibrado, el panel
   muestra el aviso **Configuración pendiente** con el botón **Configurar planos**. Al crear un
   punto nuevo, la torre y el piso se **escogen de dos listas** con lo ya configurado (ver «Formulario
   rediseñado» más abajo); si el piso no tiene plano, avisa que se le puede poner después.
   **Plano de fondo calibrado** (bloque 6 del SQL, 01-12-2026): un editor pulsa **🗺 Plano del
   piso…** debajo del mapa (atajo a la misma pantalla) y pone el plano de esa torre y piso de una de dos formas:
   **📷 Tomar la vista del visor 3D** (decisión del dueño del 02-12-2026: se toma **tal cual** la
   dejó la persona en el visor, con su área, orientación, zoom y cortes; la cámara no se mueve) o
   **📄 Cargar PDF o imagen** (del PDF se toma la primera página). Luego la persona **marca el área**
   arrastrando un rectángulo sobre la imagen, o con un clic en una esquina y otro en la opuesta (el
   botón se activa con un área válida y muestra su tamaño en píxeles) (**✂ Usar el área marcada**, o **Usar toda la
   imagen**; **✂ Recortar** lo repite) y calibra. Sobre el plano salen los puntos con la
   calibración, que se hace con dos sitios del modelo 3D o con
   **🎯 Calibrar con dos clics** (elegir dos puntos de la torre, de entrada los más separados; sirven los de otros pisos porque están uno encima de otro, y hacer clic
   donde está cada uno en el plano; el zoom de 1× a 4× ayuda a afinar). Si los círculos azules caen
   en su sitio, **Guardar plano**. Desde entonces el mapa de ese piso, en el panel y en pantalla
   completa, se dibuja sobre ese plano (la zona de los puntos con margen), con el radar girado según
   el plano. Un plano nuevo deja el anterior inactivo en el historial (no se borra); sin plano
   calibrado se sigue usando el aproximado del modelo.
8. **Elementos del modelo** (decisión del dueño del 30-11-2026): cada punto guarda los
   elementos del modelo BIM que ve, por su **IFCGUID** y el archivo del modelo. **La asociación
   es solo manual** (decisión del dueño del 01-12-2026, se quitó «Asociar automáticamente» y la
   asociación al crear un punto): se seleccionan elementos en el modelo (clic o Ctrl + clic) y se
   usa **Agregar al punto** o **Quitar del punto**. **Un elemento está en un solo punto**: si
   alguno de la selección ya está en otro punto, el panel pide confirmar antes de pasarlo
   (**Pasarlos a este punto**). **Ver en el modelo** pinta de verde los elementos del punto;
   **Ver lista** los muestra por clase (clic: lo resalta en el modelo 3D y en la foto; ×: lo quita). Los
   elementos que ya estaban asociados automáticamente se conservan. Sin un punto abierto, al seleccionar un
   elemento en el modelo el panel dice **qué punto lo ve** y lo abre. Solo editores cambian la
   asociación; todos la ven.
   **Colores por punto** (botón de arriba, junto a ⚙) pinta los elementos de **cada punto con
   un color distinto** (12 colores; con más puntos se repiten en el orden de la lista) y pone
   ese mismo color alrededor del ícono de cada punto. Debajo aparece la leyenda (código,
   espacio y cuántos elementos; clic abre el punto) y cuántos puntos activos no tienen
   elementos. Al agregar, quitar o pasar elementos los colores se actualizan; al apagar el
   botón el modelo vuelve a sus colores. Mientras está prendido, la ficha muestra el color del
   punto en lugar de «Ver en el modelo».
   Con una foto abierta y el **rumbo calibrado**, **Elementos en la foto** dibuja sobre la foto
   360 el contorno de la caja de cada elemento del punto con su **número** (el mismo de la
   lista); clic en un número lo resalta en el modelo 3D y en las listas. **Vistas para la IA** muestra las 8
   vistas de 90° alrededor del trípode, con los elementos marcados y numerados, que recibirá la
   IA (Fase A del plan de IA aprobado el 30-11-2026: por elemento, botón por foto, cupo
   mensual). Sirven para revisar que cada número caiga sobre su elemento antes de usar la IA;
   Si las marcas no caen, se recalibra el rumbo.
   **Estado de los elementos con IA** (Fase B, aprobada el 30-11-2026): con la foto abierta, un
   editor pulsa **Analizar con IA**. El panel arma las 8 vistas marcadas, el servidor se las
   manda a Claude (Sonnet 5.5) con la lista numerada de elementos y la IA responde, por número,
   **no iniciado**, **en ejecución** o **ejecutado visualmente** (o que no puede decidir), con su
   seguridad, lo que ve y si hay un defecto. Reglas fijas (con pruebas) bajan la propuesta
   cuando la evidencia no alcanza: **pendiente por revisión** (duda, poca seguridad, se ve poco,
   «ejecutado» sin evidencia fuerte), **posible no conformidad** (defecto visible o retroceso
   frente al estado validado) y **no verificable mediante fotografía** (acero de refuerzo,
   zapatas, pilotes —ni se le preguntan a la IA— o tapado / fuera de la foto). **La IA propone,
   la persona decide**: cada propuesta se **acepta** o se **corrige** (con nota), una sola vez,
   y queda como estado validado del elemento con quién y cuándo; también **Aceptar todas las
   pendientes**. «ver vista n» muestra la vista que vio la IA (quedan guardadas). Se guardan
   todos los análisis de la foto (también los que fallaron), con el modelo, los tokens y el
   costo. **Cupo mensual en pesos por proyecto** (variable de Vercel
   `I360_IA_CUPO_MENSUAL_COP`, por defecto $ 20.000; una foto cuesta unos $ 150 a $ 300): al
   agotarse no se analiza más hasta el mes siguiente. La lista de elementos muestra el estado
   validado de cada uno y el resumen por estado; **Colores: Por estado** (arriba) pinta el
   modelo con el color de cada estado validado, con su leyenda.
   **Comparación en el tiempo** (Fase C): si el punto tiene una foto anterior, la casilla
   **Comparar con la foto anterior (DD-MM-AAAA)** (marcada) hace que el panel arme también las 8
   vistas de esa foto, en las mismas direcciones (el giro guardado alinea las fechas) y con los
   mismos números, y la IA dice por elemento si **avanzó**, siguió **igual**, **retrocedió** o
   **no se puede comparar** (un cambio de luz no cuenta). Un retroceso visible pasa a **posible
   no conformidad** (regla R10). El análisis muestra el resumen («Frente a la foto del
   23-11-2026: 2 avanzaron · 7 siguieron igual · 1 retrocedió») y cada elemento **ver antes /
   después** con las dos vistas lado a lado. En la lista de elementos, **🕘** abre el
   **historial** del elemento: en cada fecha, lo que propuso la IA, el cambio frente a la foto
   anterior, lo que se aceptó o corrigió (quién, cuándo, nota), las vistas de antes y después,
   y el estado vigente. Comparar cuesta un poco más (16 vistas en vez de 8).
   **Lo ya ejecutado no se vuelve a analizar** (09-12-2026, pedido del dueño): los elementos cuyo estado
   validado (desde cualquier foto o punto) es **Ejecutado visualmente** no se mandan a la IA: no se dibujan
   en las vistas, no se le preguntan, no salen como tarjeta nueva y no cuestan. Arriba del análisis, un
   aviso verde dice cuántos y cuáles («✔ 2 elementos ya ejecutados (validados antes): no se analizan ·
   1. Nevera · 2. 900mm») con la casilla **Revisar también los ya ejecutados (daños o retrocesos)**,
   apagada por defecto, para que la IA los mire otra vez. Si todos los elementos del punto ya están
   ejecutados, «Analizar con IA» queda apagado. El servidor aplica la misma regla (`paraAnalizar` en
   `lib/inspeccion-360/estados.ts`; el pedido lleva `incluirEjecutados` cuando se marca la casilla). El
   porcentaje de cada tarjeta dice ahora **«Seguridad de la IA: 90 %»**: es qué tan segura está la IA de
   lo que vio, **no** el porcentaje ejecutado.
   **% ejecutado editable** (fase 2, 09-12-2026, bloque 14 del SQL): cada estado validado guarda su % —
   **No iniciado = 0 %**, **Ejecutado visualmente = 100 %**, **En ejecución = 1 a 99 %** escrito por la
   persona (vacío = no se midió); los demás estados no llevan %. En cada tarjeta de la IA, junto a
   «Aceptar» y «Corregir a…», la casilla **% ejecutado** arranca con el % de la propuesta (0 / 100, o el %
   que ya tenía el elemento si sigue en ejecución) y se puede cambiar antes de aceptar: el % manda el
   estado (0 → No iniciado, 100 → Ejecutado, entre 1 y 99 → En ejecución); si cambia el estado, el botón
   dice **Guardar** y muestra el chip que queda («→ En ejecución · 90 %»), y la tarjeta decidida dice
   «Corregido a: En ejecución · 90 %». En la lista de elementos el chip dice el % («En ejecución ·
   40 %»); **un clic en el chip** (o en 🕘) abre el historial con **✎ Cambiar estado y %**: estado, %,
   **nota obligatoria**, «Ahora: … → queda: …». El cambio queda en el historial como **✎ a mano** (fuente
   `manual`, quién, cuándo, nota) y **nunca pisa en silencio**: si otra persona cambió el estado mientras
   tanto, no se guarda y se dice cuál es ahora. Un elemento puesto a mano en 100 % cuenta como ejecutado
   y la IA lo deja fuera la próxima vez. El seguimiento y el valor ganado usan el % escrito para «En
   ejecución» (sin % escrito, el peso elegido arriba). Ruta `POST /api/inspeccion-360/estados`
   (`cambiarEstado` en `service.ts`); reglas en `lib/inspeccion-360/estados.ts` (`porcentajeParaGuardar`,
   `estadoDePorcentaje`, `porcentajeDe`). Sin el bloque 14 los estados se siguen guardando, pero el % escrito
   no (la pantalla lo avisa) y el cambio a mano pide ejecutar `supabase/inspeccion-360.sql`.
   **Foto ya revisada con IA** (09-12-2026): junto a «Analizar con IA», el botón **✕ Cerrar análisis**
   oculta el análisis de la foto (tarjetas, selector y resaltado violeta; no borra nada) y deja una línea
   «Análisis cerrado (fecha). N propuestas esperan su revisión.» con **Ver análisis** para abrirlo otra vez;
   un análisis nuevo o cambiar de foto lo vuelve a abrir. Si la foto ya tiene un análisis terminado, el
   título dice **✦ Revisada con IA** y «Analizar con IA» primero muestra un aviso amarillo **⚠ Esta foto ya
   fue revisada con IA** (quién y cuándo, cuántas propuestas siguen sin revisar, que gasta cupo otra vez)
   con **Sí, analizar otra vez** o **Cancelar**. Sobre la foto 360°, en la esquina de arriba a la
   izquierda, la insignia **✦ IA** (con el número de propuestas por revisar, o ✓ si todo está revisado)
   dice que esa foto ya se analizó; un clic lleva a la pestaña «Elementos (IA)» y abre el análisis. Los
   análisis fallidos o rechazados no cuentan como revisión (`revisionIA` en `lib/inspeccion-360/ficha.ts`).
   **Elemento resaltado entre la foto, las listas y el modelo 3D** (selección bidireccional,
   fase 1 aprobada el 07-12-2026): al tocar un elemento en **Ver lista**, su **número en la foto
   360** o su **tarjeta de la IA**, ese elemento queda resaltado a la vez en todas partes: el
   modelo 3D lo **pinta** (violeta `#7C3AED` si la IA propuso un estado que nadie ha aceptado
   ni corregido en el último análisis de la foto abierta; azul `#0063A3` si no) y la cámara del
   visor **se para en el trípode y gira suavemente** hasta mirarlo; la foto gira hacia él (si se
   tocó en la lista o en la tarjeta; si se tocó en la foto se queda quieta) y dibuja su contorno
   más grueso, con una etiqueta «12 · Muro M-12», aunque «Elementos en la foto» esté apagado; su
   fila de la lista y su tarjeta de la IA quedan marcadas con el mismo color (la lista se
   desplaza hasta la fila). Arriba de la lista, «Resaltado: …» dice cuál es, con **Mirar**
   (vuelve a girar la foto hacia él) y **✕** (quita el resaltado). Al aceptar o corregir la
   propuesta pasa de violeta a azul. **No usa la selección de Trimble** (que taparía el color) y
   no guarda nada: al quitar el resaltado o elegir otro, el elemento vuelve al color que tenía
   (por punto, por estado, semáforo o el del modelo).
   **Al revés, desde el modelo 3D** (fase 2, aprobada el 07-12-2026): con un punto abierto, un clic
   sobre **un** elemento de ese punto en el modelo lo resalta igual: la foto abierta gira hacia él,
   su fila de la lista y su tarjeta de la IA se centran dentro de su lista (la página del panel no
   se mueve; si la fila ya se ve, la lista se queda quieta) y el modelo lo pinta; la cámara se
   queda donde la dejó la persona. Si no hay foto abierta, al abrir una la foto **ya mira** al
   elemento resaltado. Solo cuenta una selección de exactamente un elemento del punto: varios (Ctrl
   + clic, para «Agregar al punto» / «Quitar del punto»), un elemento de otro punto, un espacio o el
   piso no cambian nada, y la misma selección no vuelve a resaltarlo después de quitarlo con ✕
   (hay que seleccionarlo otra vez). Mientras el elemento está seleccionado en Trimble se ve con el
   color de selección de Trimble; el violeta o azul aparece al soltar la selección. Desde «Lo ve
   C02 →» (sin punto abierto) el punto se abre con ese elemento ya resaltado.
   **En la comparación y en pantalla completa** (fase 3, aprobada el 07-12-2026): en **Comparar
   fechas** las dos fotos («antes» y «después») giran juntas hacia el elemento resaltado y las dos
   dibujan su contorno con la etiqueta, así se ve cómo estaba y cómo está ese mismo elemento. La
   pestaña de **Pantalla completa** de una foto dibuja los mismos elementos que la foto del panel
   (todos con «Elementos en la foto», si no solo el resaltado) y gira hacia el elemento cuando se
   resalta en el panel; un clic en un número dentro de la pestaña lo resalta en el modelo 3D y en
   las listas del panel (la cámara del visor gira hacia él; la pestaña se queda quieta). La
   pestaña de pantalla completa de la comparación también muestra el elemento resaltado en las
   dos fotos y gira con el panel (en ella los números no se tocan). Solo cuenta lo que se resalta
   en el panel mientras la foto o la comparación sigue abierta allí.
   **▣ Aislar piso** (02-12-2026): cada grupo de la lista de puntos tiene este botón. Deja
   visibles en el modelo 3D solo los elementos de esa torre y piso (los que arrancan entre su nivel,
   el promedio del piso bajo sus trípodes, y el del piso siguiente de la torre, o 3,5 m más arriba),
   pone una caja de sección alrededor de ellos y acerca la cámara (`franjaDelPiso` / `enFranja` en
   `mapa.ts`, `LectorModelo.aislarPiso`). **Mostrar todo** quita la caja y vuelve a mostrar el modelo.
   **Ícono de ampliar** (04-12-2026, pedido del dueño): el botón de texto pasó a ser un ícono cuadrado
   **⤢ Ampliar** a la derecha de cada piso: carga el modelo del piso si falta, lo aísla y acerca la
   cámara; con el piso aislado el ícono queda azul y cambia a «reducir» (clic: mostrar todo). Sale en
   todos los pisos: apagado, con su motivo al pasar el ratón, si el piso no tiene puntos ni elemento 📍
   o si falta cargar el modelo. Cada fila muestra el piso, el chip **Plano ✓ / Sin calibrar / Sin
   plano**, «N puntos · M fotos» (o «Sin puntos») y, para los editores en los pisos sin puntos,
   **+ Punto**, que activa el clic en el modelo con ese piso ya elegido en el formulario.
   **Unidades constructivas por encima de las torres** (bloque 12 del SQL, 07-12-2026, corrección del
   dueño; reemplaza el bloque 11, cuya tabla `i360_unidades` queda sin uso y no se borra). La unidad
   constructiva es una **fase, etapa, tramo o sector** del proyecto y está por encima de la torre:
   **proyecto › unidad constructiva › torre › piso › punto**. Una unidad agrupa una o varias torres y
   cada torre pertenece a una sola unidad (o a ninguna). En ⚙ › «Planos de los pisos», la sección
   **Unidades constructivas** tiene dos partes:
   - **Unidades**: columnas con título **Tipo | Nombre | Sigla | Orden**: el tipo (Fase, Etapa, Tramo,
     Sector u Otro), el nombre, la **sigla** escrita a mano (ET1; bloque 13, 07-12-2026: mayúsculas,
     números o guiones, hasta 10, `normalizarSigla`; la casilla vacía no muestra ningún ejemplo en gris)
     y el orden en las listas; debajo, «🏢 N torres: Torre 3 (TR3)». **+ Nueva unidad** propone la siguiente «Etapa N» libre con sigla ETN
     (`sugerenciaUnidad`) y se crea con **Crear unidad**. Ni el nombre ni la sigla pueden repetir los de
     otra unidad (sin importar mayúsculas ni tildes, `validarUnidad`). **×** la quita, con confirmación:
     sus torres quedan sin unidad.
   - **Torres**: columnas **Código | Nombre | Unidad**. El **código es la sigla de la torre** (TR2, el
     de los códigos de los puntos) y se puede **editar** (07-12-2026, decisión del dueño: código y sigla
     eran el mismo dato; la sigla aparte del bloque 13 se quitó y su columna de `i360_torres` queda sin
     uso). Si se cambia el código de una torre con pisos, pide confirmación («¿Cambiar el código TR2 por
     TR3?…»): los puntos de esa torre, en todos sus pisos, cambian de código (el anterior queda en el
     historial de cada punto), y sus planos, elementos de referencia y pisos agregados pasan al código
     nuevo; la fila de la torre (nombre y unidad) también (`planRenombrarTorre` en `pisos.ts`,
     `guardarTorre` con `nuevaTorre`). Un código que ya usa otra torre se rechaza («La torre TR4 ya
     existe: escoja otro código.») antes de mover nada; al terminar sale «La torre TR2 ahora es TR3 (N
     puntos con código nuevo)». El nombre (propuesto con el número del código, TR4 → «Torre 4»,
     `sugerenciaTorre`) se escribe a mano y la lista escoge la **unidad** («Sin unidad» o una de las
     unidades, con su sigla). El nombre no puede repetir el de otra torre de la misma unidad
     (`validarTorre`). **+ Nueva torre** agrega una torre que todavía no tiene pisos (código, nombre y
     unidad; el nombre sigue al código mientras no se escriba a mano); sale
     con la nota «Sin pisos todavía» y su **×** la quita si fue un error (`POST
     /api/inspeccion-360/unidades/torre/quitar`, queda inactiva). En «+ Agregar piso», el cuadro de la
     torre ofrece la lista de torres conocidas. Guardar una fila no borra lo que se cambió en las otras.
   Solo los editores las cambian; el resto las ve. Nada se borra: cambiar una unidad o una torre deja la
   fila anterior inactiva con su motivo; la unidad conserva su `clave` en todas sus versiones, así sus
   torres siguen en ella al renombrarla. Si otra persona la cambió primero, se rechaza. Guardadas en
   `i360_unidades_obra` y `i360_torres` (`GET/POST /api/inspeccion-360/unidades`,
   `POST /api/inspeccion-360/unidades/quitar`, `POST /api/inspeccion-360/unidades/torre`; reglas en
   `lib/inspeccion-360/unidades.ts`). La lista de planos de esa misma pestaña va igual: unidad › torre ›
   pisos, y al final «Sin unidad». Para pasar toda una torre a otro código, cámbielo en la fila de la
   torre; al editar el código de torre de un solo piso, el nombre y la unidad se quedan con el código
   anterior: asígnelos al código nuevo.
   **Lista del panel Unidad › Torre › Piso**: en el panel del visor 3D los pisos se agrupan por unidad
   constructiva, en el orden configurado. Cada grupo tiene encabezado con ▸/▾ para plegarlo, ícono y
   nombre de la unidad, su tipo, «N torres» (al pasar el ratón, sus nombres) y el resumen «N pisos ·
   N puntos · N fotos»; dentro, cada torre abre con «🏢 Torre 1 TR1» y sus pisos van debajo, con
   sangría. La sigla de la unidad sale como chip junto a su nombre, y el código de la torre junto al
   nombre de la torre (`etiquetaUnidad`); el filtro muestra «Etapa 1 (ET1)». Las torres sin unidad van al final en «Sin unidad» (para los editores, **Asignar
   unidad…**, que abre ⚙ › «Planos de los pisos»). Con más de un grupo aparece el filtro **Todas las
   unidades**. El grupo del piso elegido no se pliega. Los avisos y «+ Nuevo punto» nombran el piso por
   su torre («Torre 4 · PISO2», o «TR4 · PISO2» si la torre no tiene nombre; `gruposDeUnidad`,
   `nombreTorre` y `nombreDePiso`). Al cerrar ⚙ la lista vuelve a leer las unidades. Si el bloque 12
   no se ha corrido, la lista se agrupa por código de torre y la sección pide ejecutarlo; sin el bloque 13,
   guardar una unidad pide ejecutar otra vez el SQL.
   **Dentro del piso: Unidad › Espacio › Punto** (09-12-2026, pedido del dueño): al desplegar un piso,
   sus puntos siguen la jerarquía de la información. Primero cada **unidad** del punto («🚪 APT201 · 3
   puntos · 3 fotos», ordenadas por número: APT2 antes que APT10), debajo cada **espacio** («Cocina»,
   «Sala comedor», con «Sin espacio» al final) y dentro sus puntos (C01, C03…, con fotos y última fecha).
   Un mismo espacio escrito distinto («Cocina» y «cocina ») va junto. Lo mismo en la pestaña **Niveles y
   puntos** de la página del proyecto, donde la tabla de cada nivel trae filas de unidad y de espacio
   (`porUnidadYEspacio` en `lib/inspeccion-360/pisos.ts`).
   **Trípode provisional** (04-12-2026, fase 1 del plan del dueño): en «+ Nuevo punto», al hacer clic en la
   losa el visor 3D dibuja el trípode en azul Trimble (#0063A3): la varilla desde la losa hasta el lente
   (1,50 m), tres patas cortas y la etiqueta «Trípode (1.50 m)», con las marcas del visor
   (`addLineMarkups` y `addTextMarkup`, en milímetros; `marcasTripode` en `lib/inspeccion-360/tripode.ts`).
   Se borra al cancelar, al guardar o al cerrar el panel, y solo se quitan sus propias marcas, nunca las
   del usuario. Si el visor no acepta las marcas, queda un ícono a la altura del lente con un aviso.
   **Fase 2** (04-12-2026): al cambiar «Altura trípode (m)» el trípode se redibuja (una vez, un momento
   después de dejar de escribir) solo con alturas válidas de 0,50 a 2,50 m (`alturaValida`); con una no
   válida se queda con la última y el formulario lo avisa. Con torre, piso y unidad completos la etiqueta
   lleva el código corto del punto que se va a crear («C01 (1.65 m)»). El texto del piso tocado pasó a un
   recuadro azul «Trípode provisional ubicado» con la losa (x, y, z), la z del lente y el elemento tocado
   (su IFC GUID, solo lectura).
   **Fase 3** (04-12-2026): con el formulario abierto el clic en el modelo sigue activo: otro clic sobre un
   piso mueve el trípode y actualiza las coordenadas y el elemento, sin borrar lo que se escribió (la
   altura incluida). Un clic fuera del piso avisa y deja el trípode donde estaba. Si el visor apaga el
   clic, **✥ Mover trípode** lo vuelve a activar. **Esc** o «Cancelar» cierran el formulario y borran el
   trípode; salir del formulario de otra forma (un ícono de punto, otra pestaña) también apaga el clic.
   **Formulario rediseñado** (04-12-2026, fase 1 del plan del dueño): «Nuevo punto de captura» muestra
   arriba la cápsula azul «Código a crear: LAB-TR4-P01-APT501-C01», que cambia mientras se escribe.
   **El nivel sale solo al poner el trípode** (08-12-2026, pedido del dueño): la torre y el piso se buscan
   por el sitio del clic en la losa: la altura del clic cae en la franja de un piso (la misma de «Aislar
   piso», `franjaDelPiso`, con sus puntos y su elemento de referencia; 0,30 m de tolerancia por la losa) y,
   si ese elemento da contorno, dentro de él (`pisoDelToque` en `mapa.ts`). Entre torres a la misma altura
   decide el contorno o, sin contorno, el punto más cercano (hasta 25 m); si no se puede saber, no adivina
   y la persona elige. Sale la fila «Nivel: Torre 4 · PISO2 (plano calibrado ✓) · según el sitio del
   trípode» con **Cambiar**, y con el nivel listo aparecen el plano 2D y los chips de unidades del piso. Si
   se mueve el trípode, el nivel lo sigue; si cae donde no hay piso conocido (la cubierta), el nivel se
   borra y se abren las listas (nunca se queda callado con el piso anterior). Lo que la persona escoge a
   mano ya no cambia al mover el trípode; si no coincide con la altura del trípode, un aviso dice «⚠ Por su
   altura, el trípode está en Torre 4 · PISO2…» con **Usar ese piso**. Sin piso detectado, el nivel sale de
   «Guardar y otro», del piso aislado en el visor o del punto elegido, como antes (la unidad se conserva
   solo en el mismo piso); sin nivel conocido, la elección sale abierta. **Torre y piso en dos
   listas** (08-12-2026, pedido del dueño: la lista «Piso con plano configurado» y los cuadros de Torre y
   Piso repetían el mismo dato): **Torre** despliega las torres configuradas (las de los pisos y las
   agregadas en ⚙ sin pisos todavía), agrupadas por unidad constructiva («Etapa 1 (ET1)» › «Torre 1
   (TR1)»; `gruposDeUnidad`, `etiquetaTorre`), y **Piso** despliega solo los pisos de esa torre, por nivel,
   con su plano y sus puntos («P05 — plano calibrado · 2 puntos»; `etiquetaPiso` en `mapa.ts`; también los
   pisos que solo tienen elemento de referencia). Al cambiar de torre, el piso se conserva solo si esa
   torre lo tiene. Para una torre o un piso que aún no están configurados, **+ Otra torre…** / **+ Otro
   piso…** abren un cuadro para escribir el código (en mayúsculas, «Ej.: TR1» / «Ej.: P05»), con
   **Lista** para volver; una torre sin pisos todavía pide escribir el piso. **Unidad *** tiene chips con las unidades que ya tienen
   puntos activos en ese piso (`unidadesDelPiso` en `codigos.ts`). Altura, zona y referencia física van
   plegadas en «Detalles de replanteo», con la altura a la vista; se abren solas si la altura no es
   válida. El pie dice qué falta para guardar. Se guardan los mismos datos que antes.
   **Plano 2D en vivo** (fase 2): debajo del formulario, «Ubicación en plano 2D» muestra el plano
   calibrado del piso con sus puntos en gris y el punto nuevo en azul con su código; se mueve con cada clic
   en la losa y arriba van sus coordenadas X e Y. Sin nivel elegido pide elegirlo; mientras lee el plano
   dice «Cargando el plano…»; si el piso no tiene plano (o no está calibrado) avisa que el punto se puede
   guardar igual y ponerle el plano después en ⚙. La lectura del plano es común con la ficha del punto
   (`usePlanoFondo` en `components/inspeccion-360/planoFondo.ts`).
   **Guardar y otro** (fase 3): guarda el punto y deja listo el siguiente: conserva el piso, la unidad, la
   altura y la zona, borra el espacio y la referencia, quita el trípode y deja activo el clic en la losa
   con el aviso verde «Punto … guardado. Haga clic en la losa para ubicar el siguiente.». El número
   siguiente (C02, C03…) sale de los puntos guardados, leídos otra vez, no de sumar en pantalla.
   «Guardar punto» guarda y abre la ficha, como antes; Esc o «Cancelar» terminan la serie.
   **Plano que no cubre el punto** (07-12-2026): si el plano calibrado del piso deja el punto actual
   lejos de la imagen (por ejemplo, un plano calibrado con los puntos de otro modelo de la misma torre),
   el mapa deja de lado ese plano y dibuja la planta leída del modelo, con el radar y los puntos, y avisa
   en amarillo «Este punto cae fuera del plano calibrado del piso… Recalibre el plano en ⚙ › Planos de
   los pisos». Vale para la ficha, la pantalla completa, la comparación y el plano 2D del punto nuevo
   (`fondoNoCubre` en `lib/inspeccion-360/mapa.ts`; un 3 % de holgura en el borde de la imagen).
   **Ancho mínimo del panel** (07-12-2026): el contenido del panel del visor nunca baja de 540 px. El
   ancho del panel lo pone Trimble Connect (se ensancha arrastrando su borde derecho; la Workspace API no
   tiene cómo fijarlo desde la extensión), así que si se abre más angosto el contenido no se aprieta: se
   desplaza hacia el lado y arriba queda fija una franja azul «↔ El panel está angosto (376 de 540 px):
   arrastre su borde derecho hacia la derecha hasta que desaparezca este aviso.»
   (`AnchoMinimoPanel` en `components/inspeccion-360/`, `ANCHO_MINIMO_PANEL` en `lib/inspeccion-360/anchoPanel.ts`).
   **📍 Elemento de referencia del piso** (bloque 10 del SQL, 04-12-2026): en ⚙ › «Planos de los pisos»
   cada piso tiene **📍**: se selecciona en el visor 3D la losa del piso (o una columna, o varios
   elementos) y «Usar la selección del visor» guarda sus IFC GUID y su caja conjunta en
   `i360_pisos`. Con ella el piso se reconoce en el modelo: su nivel es el fondo del elemento, su
   techo el nivel del piso siguiente (o un piso de alto si es losa, o el alto del elemento si es una
   columna o un muro) y, si el elemento es ancho (≥ 3 × 3 m), su contorno con 1 m alrededor deja por
   fuera los elementos de otra torre a la misma altura (`franjaDeReferencia` en `pisos.ts`). Así
   «Aislar piso» crea la caja de sección de todo el piso aunque no tenga puntos, y el elemento manda
   sobre el promedio de los trípodes. Elegir otro elemento deja el anterior inactivo con su motivo;
   editar el piso lo mueve con él y quitar el piso lo deja inactivo (`GET/POST /api/inspeccion-360/pisos`).
   **Menú lateral del proyecto** (04-12-2026, `/manifest-inspeccion-360.json` → `/inspeccion-360`,
   `ProyectoInspeccion.tsx`): sin el visor 3D, con cuatro pestañas: **Niveles y puntos** (cada nivel
   configurado por torre, con plano, elemento 📍, puntos, fotos y fecha de la última; ▸ despliega sus
   puntos con «Ver en el visor», que abre el visor 3D con el modelo del punto), **Acciones**,
   **Seguimiento de obra** y **⚙ Configuración** (editores y administradores). «🧊 Abrir en el visor 3D»
   abre el modelo donde están la mayoría de los puntos. Crear puntos, tomar fotos y aislar pisos sigue
   en el panel del visor.
   Si el modelo del piso no está cargado en el visor, «Aislar piso» lo carga solo (el del elemento de
   referencia y los de sus puntos, `modelosDelPiso` en `pisos.ts` + `cargarModelos` en `modeloVisor.ts`: por el id del archivo aunque esté en una carpeta del visor que no se ha abierto, o como versión del modelo), espera a que
   termine de cargar y aísla el piso; si el archivo ya no está en el proyecto, lo dice.
   **🧊 Plano desde el modelo 3D** (04-12-2026, `capturaPlanta.ts` + `capturaVisor.ts`): en ⚙ → Planos,
   al editar un piso que tiene 📍, el botón toma el plano solo. Guarda la cámara, los cortes y los
   íconos del visor; quita los íconos de los puntos un momento; pone la cámara en planta ortogonal sobre
   el piso y un corte horizontal a 1,20 m sobre el piso (cara superior de la losa, o base de una columna
   o muro); toma una imagen con dos marcas de color puro (magenta y cian, a 3 m del centro) y otra sin
   ellas; devuelve la vista. **No toca la visibilidad** (decisión del dueño: lo que tenía oculto sigue
   oculto). Calibra con las marcas: la escala y el giro salen de la distancia y dirección entre ellas y
   el centro, de la cámara (si el visor dibuja los íconos corridos, se corren igual y no afecta); revisa
   que la imagen no esté girada y que el medio de las marcas cuadre con el centro, y si no, deja el
   plano sin calibrar para los dos clics. Recorta a la zona del piso: el 📍 con 1 m alrededor cuando
   abarca el piso (3 m o más por lado: la losa, muros del contorno), si no los puntos de captura con 3 m,
   y si tampoco hay, la imagen completa. Si el piso ya tiene plano, pregunta antes; al guardar, el
   anterior queda en el historial. Medido en Trimble real (fase 2): el corte correcto es +Z, la cámara
   se centra donde se le pide con +Y arriba, pero el visor **no respeta `orthoSize`** ni reporta el real
   (pedido 2,2 m; reportó 21,45 y 19,22; real 25,0 m, comprobado con el edificio de 10,2 × 15,2 m), por
   eso las marcas.
   **📍 Acciones sobre las fotos** (Fase 1, bloque 7 del SQL, 03-12-2026): abajo a la derecha de la
   foto (en el panel y en pantalla completa) está **Nueva acción**. Al pulsarlo, un mini pin sigue al
   ratón; un clic en la foto lo fija (Esc cancela) y se abre un formulario flotante: **título**,
   descripción, **tipo** (Observación, No conformidad, Pendiente, Seguridad, Calidad), **fecha de
   vencimiento**, **destinatario** (miembros del proyecto), **oficio** (Mampostería, Pañete, Estuco y
   pintura, Enchapes, Eléctrico, Hidrosanitario, Carpintería, Estructura, Otro), **prioridad** (Baja,
   Media, Alta, Crítica: color del pin) y **estado** (Abierta, En proceso, Cerrada: gris al cerrarse),
   con **Guardar**. Cada acción queda como un pin en ese sitio de la foto (tooltip con título, estado
   y vencimiento); clic en el pin la abre para verla o cambiarla. El pin sale también, más tenue, en
   las otras fechas del punto (están alineadas). Editores crean y cambian todo; el destinatario solo
   el estado; los demás la ven. Nada se borra: **Anular…** con motivo. Con control de versión. La
   pestaña de pantalla completa le pide al panel que guarde (el panel debe seguir abierto). También
   en la **comparación de fechas** (panel y pantalla completa, 03-12-2026): las dos fotos muestran los
   pines (normales en la foto donde se marcó cada acción, tenues en la otra) y la nueva acción queda en
   la foto del lado donde se hizo el clic.
   **Foto, mapa y acciones conectados** (04-12-2026, como la maqueta aprobada por el dueño): clic en el
   pin de una acción **en el mapa del piso** (sin arrastrarlo) la elige y las fotos **giran solas hasta
   ella** (en el visor de una foto y en la comparación; la mirada no pasa de ±34° hacia arriba o abajo,
   `miradaHacia`). La acción elegida se ve con el pin más grande en las fotos y con un anillo en el
   mapa, y bajo la foto sale una tira con título, estado, **distancia al trípode** (en planta,
   `distanciaAlTripode`) y los botones **👁 Mirar aquí**, **Abrir** y **×**. Clic en el pin de la foto la
   elige también (resaltada en el mapa) y abre su formulario, como antes. Al llegar desde la lista de
   acciones, la foto gira hacia la acción. Arrastrar un pin del mapa sigue moviéndolo también en la
   foto. Sobre las fotos de la comparación, abajo a la izquierda: **🔒 Sincronizadas / 🔓 Sueltas**
   (sueltas: cada foto gira por su lado para revisar una; al volver a sincronizar, la «después» se pone
   donde mira la «antes»; no cambia el giro de alineación guardado), **🗺 Mapa radar** (muestra u oculta
   el mapa del piso) y **⛶ Pantalla completa**.
   **Minimapa con radar** (04-12-2026, como la maqueta aprobada por el dueño): el mapa del piso tiene
   cabecera con torre, piso y punto, y **hacia dónde mira la foto** en grados desde el norte del modelo
   (+Y), en sentido horario (`rumboDeBrujula`); 🔒 cuando la persona solo puede mirar. El radar va en
   azul Modus con su eje punteado, hay una **flecha de norte** y un **zoom** (+, −, ⟲) alrededor del
   punto actual que no agranda las marcas. Cada punto de captura tiene **color según sus acciones**
   (`estadosDePuntos`, regla del dueño): **rojo** si tiene una no conformidad sin cerrar (abierta o en
   proceso), **azul** si tiene acciones y todas están cerradas, **gris** si no tiene acciones o tiene
   alguna pendiente; las anuladas no cuentan. Los puntos sin fotos van con borde punteado. Abajo, la
   leyenda de los tres colores y avisos de «Cargando», «Sin plano», «Sin radar» y, si no se pudo leer
   el estado de los puntos, un aviso en rojo con **Reintentar**.
   **Plano técnico** (04-12-2026, imagen de referencia del dueño): el mapa va sobre una cuadrícula
   clara, con losas claras y muros azul oscuro. Un plano subido o tomado del modelo 3D pasa por un
   filtro que convierte cualquier color en líneas azul oscuro sobre fondo claro; el botón **◐** de la
   cabecera vuelve a los colores originales del plano (se recuerda en este navegador). Cada punto es
   un círculo blanco con una **cámara**, con el anillo del color de su estado (el actual con anillo
   azul y halo), y debajo el **nombre del espacio** en mayúsculas.
   **Fase 2** (03-12-2026): en el menú principal, **📍 Acciones · N abiertas · M vencidas** abre la
   lista del proyecto con filtros por estado, prioridad, tipo, oficio, destinatario, torre y piso,
   «Solo vencidas», «Ver anuladas» y búsqueda en título o descripción (vencidas primero, luego por
   prioridad y vencimiento). Clic en una acción abre su punto en la foto donde se marcó, mirando
   hacia el pin y con el formulario abierto. **⬇ Excel** descarga las acciones que se ven. Si hay
   vencidas, el panel muestra el aviso con **Ver vencidas**, y en la ficha de cada punto la pestaña
   **Acciones** las lista con «Ver en la lista del proyecto →», que abre la lista filtrada por ese punto
   (`GET /api/inspeccion-360/acciones`, `filtrarAcciones` / `resumenAcciones` / `tablaAcciones` en
   `acciones.ts`, pantalla `ListaAcciones.tsx`).
   Mientras la lista está abierta, el **visor 3D muestra un pin por cada acción que se ve**, del color
   de su prioridad (gris si está cerrada), en el sitio del modelo donde está: un rayo desde el trípode
   del punto hacia el pin de la foto (azimut = rumbo − yaw, elevación = pitch) hasta el primer elemento
   que encuentra entre 0,3 y 15 m (sin choque, a 2 m; sin rumbo calibrado, en el trípode). Los pines
   siguen los filtros; clic en un pin del modelo abre la acción en su foto. Al salir de la lista se
   quitan (`lib/inspeccion-360/acciones3d.ts`, `LectorModelo.cajasCerca`, `iconoPin`).
   **Acciones en el mapa del radar** (bloque 8 del SQL, 03-12-2026): el mapa del piso (en la ficha, en
   la comparación y en las pestañas de pantalla completa) muestra las acciones del punto como pines de
   su color, en el sitio calculado. Cuando el rayo cae fuera del espacio real, un editor **arrastra el
   pin en el mapa** hasta donde está; se guarda x, y del modelo (`planta_x`, `planta_y`, con versión)
   y el visor 3D lo pone ahí, con la altura según el pitch de la foto entre piso y techo
   (`posicionEnPlanta`). Un pin ubicado a mano lleva un punto de color en el centro. No se acepta un
   sitio a más de 40 m del punto (`validarPlanta`, `PUT /api/inspeccion-360/acciones/<id>/planta`).
   **Un solo sitio para la foto, el mapa y el 3D**: al arrastrar el pin en el mapa, el pin de la foto
   gira para mirar hacia allí a la misma altura (`sitioDesdeMapa`); con **✥ Mover pin** (en el
   formulario de la acción) y un clic en la foto, el pin de la foto cambia de sitio y el del mapa gira a
   la misma distancia (`plantaDesdeFoto`); los dos se guardan juntos. Ningún pin sale del área del mapa
   del piso (los puntos del piso con 4 m de margen): el rayo que sale por una ventana se queda en el
   borde (`hastaElBorde`, `dentroDelRango`), igual en el mapa y en el visor 3D.
   **Editar y quitar pisos** (bloque 9 del SQL, 03-12-2026): en ⚙ › «Planos de los pisos» cada piso tiene
   **✎** (cambiar torre y piso) y **🗑** (quitar). Editar cambia el código de sus puntos
   (LAB-TR-P1-… → LAB-TR1-P1-…; el anterior queda en `codigos_anteriores`) y mueve su plano; si el piso
   nuevo ya existe, los puntos se unen a él, salvo que los dos pisos tengan plano o un código nuevo ya
   exista. Las fotos ya subidas al CDE conservan su nombre de archivo. Quitar solo se permite en pisos sin
   puntos activos y deja su plano inactivo con el motivo (`lib/inspeccion-360/pisos.ts`,
   `POST /api/inspeccion-360/pisos/renombrar` y `…/pisos/quitar`). Los pisos se ordenan por nivel:
   sótanos primero (PS1, S0), luego P1, P2… y la cubierta al final, también en la lista principal.
   La **lista principal** muestra los niveles configurados (con puntos, con plano o con elemento de referencia) por torre, plegados, con el estado del plano, cuántos puntos y cuántos con fotos y «Aislar piso»; ▸ despliega sus puntos agrupados por unidad (el nivel del punto elegido se abre solo; «Desplegar / Plegar todos»).
9. Una captura equivocada se **anula** con motivo (queda en la lista); un punto se
   **desactiva** con motivo y suelta sus elementos del modelo (quedan en el historial). Nada
   se borra.
10. **📊 Seguimiento de obra** (menú principal del panel, Fase 1 aprobada el 01-12-2026): una
    tarjeta por foto, la más reciente primero, medida contra la **línea base vigente del
    Presupuesto** a la fecha en que se tomó: número de elementos del punto, **valor planeado**
    (lo que la línea base planeaba tener hecho de esos elementos ese día), **% de ejecución**,
    **valor ganado**, SPI y **semáforo** (Pendiente por iniciar, Atrasado, Al día, Adelantado,
    Terminado; «Sin medir» si ningún elemento tiene un estado que diga cuánto va y «Sin
    programa» si sus elementos no están en partidas de la línea base). Filtros por torre, piso
    y semáforo, «Solo la última foto de cada punto» (marcado al abrir) y un resumen con la
    última foto de cada punto. Clic en una tarjeta muestra sus elementos: partida, fechas
    planeadas, estado vigente a la fecha de la foto (de esa foto, de una anterior o validado a
    mano), % planeado y ejecutado, PV y EV. El % de un elemento sale del estado que validó una
    persona: Ejecutado visualmente = 100 %, En ejecución = el % escrito al validar (bloque 14) o, si
    no se escribió, 25, 50 (por defecto) o 75 % según se elija arriba (se recuerda en ese navegador),
    No iniciado = 0 %; Pendiente por revisión,
    Posible NC, No verificable o sin estado no se miden (cuentan 0 en el valor ganado). Solo
    lee: no escribe en el Presupuesto.
    **Fase 2** (01-12-2026): **⬇ Excel** descarga las fotos que se ven (con los filtros) en la
    hoja «Fotos» y sus elementos en la hoja «Elementos», con fechas DD-MM-AAAA. El botón de
    colores **Semáforo** (junto a «Por punto» y «Por estado») pinta en el modelo cada elemento
    con su semáforo en la última foto de su punto (rojo atrasado, gris pendiente por iniciar,
    verde al día, azul adelantado, verde oscuro terminado, amarillo sin medir; «Sin programa»
    queda con su color) y pone al ícono de cada punto un aro con el semáforo del punto. Usa el
    mismo peso de «En ejecución» que el cuadro y se repinta al validar estados.
    **Fase 3** (01-12-2026): en Presupuesto → Avance de obra, cada corte puede **leer el avance
    de las fotos 360°** a su fecha y la persona elige qué tareas toman ese % (ver la sección de
    Presupuesto, «Con las fotos 360°»). Una foto anulada no cuenta para el avance.
    **Curva S** (fase 1 aprobada el 09-12-2026, solo en la página principal; el panel del visor
    sigue con el cuadro): arriba de la pestaña se elige **📈 Curva S** o **Por foto (cuadro)** (se
    recuerda en ese navegador). La curva mide **todos los elementos del modelo vinculados a
    partidas con costo de la línea base vigente**, estén o no en puntos 360°: el planeado de la
    línea base (punteado azul), el ganado con un punto por periodo (verde) hasta la **fecha de
    corte** (línea roja; de entrada, hoy), la **proyección al ritmo actual** (punteado verde) hasta
    la terminación proyectada, y la línea del fin de la línea base. Al pasar el mouse por un punto
    se ven el planeado, el ganado, el SPI y cuántos elementos avanzaron en ese periodo.
    Indicadores al corte: presupuesto medido (y de cuánto de la línea base: las partidas sin
    elementos, como preliminares o administración, quedan por fuera), planeado, ganado, SPI,
    variación en $ y en días hábiles (cronograma ganado, como en Presupuesto) y terminación
    proyectada, más la **cobertura** («$ X de $ Y del presupuesto medido está en puntos 360°»). Lo
    ganado de un elemento es su costo planeado × el % de su estado vigente al final de cada periodo
    (el de una foto cuenta desde la fecha de la foto; los mismos % del cuadro); **un elemento sin
    estado validado cuenta 0** (decisión 4 del dueño). Se elige el periodo (semana, quincena —del 1
    al 15 y del 16 a fin de mes— o mes; se recuerda), la fecha de corte, medir en $ o en % y cuánto
    vale «En ejecución» sin % escrito (el mismo del cuadro). «▸ Ver los valores de cada periodo»
    abre la tabla y **⬇ Excel** descarga las hojas «Curva S» (cada periodo) e «Indicadores».
    **Datos del modelo** (curva S fase 2, 09-12-2026, bloque 15 del SQL): para que la fase 3 pueda
    medir y agrupar por disciplina, piso, categoría y familia, ⚙ › **«Datos del modelo»** (la ven
    administradores y editores) muestra cuántos elementos vinculados a partidas del Presupuesto hay
    y cuántos ya se leyeron. En el panel del visor, **Leer datos del modelo** lee de los modelos
    cargados, por tandas, la clase IFC, el nombre, el tipo (la familia en el modelo, como
    «Muro básico:Bloque 15») y la caja de cada elemento vinculado, y los guarda por IFCGUID en
    Supabase (nada se escribe en el modelo). El **piso** sale de la altura del elemento contra los
    elementos de referencia de los pisos («🎯 Elemento del piso» en «Planos de los pisos», la misma
    regla de «Aislar piso»); sin referencia que lo contenga queda **«Sin piso»**. Leer otra vez
    actualiza lo que cambió en el modelo y dice cuántos son nuevos, cuántos cambiaron (y de ellos
    cuántos de piso) y cuántos siguen iguales; avisa los que ya no están en el modelo y los modelos
    que faltan por cargar, con **Cargarlos y leer**. Si después se renombra o se quita un piso, o
    cambia su elemento de referencia, aparece «N elementos tienen un piso distinto…» con
    **Actualizar pisos** (no hace falta volver a leer el modelo). Cada modelo lleva su
    **disciplina** (EST Estructura, ARQ Arquitectura, HID Hidrosanitaria, ELE Eléctrica, MEC
    Mecánica, OTR Otra): la app la **sugiere por el nombre del archivo** (MAL-EST-TR1, «Redes
    hidrosanitarias»…; si el nombre no dice ninguna o dice dos, no sugiere) y la persona la guarda
    con **Guardar disciplinas**; al cambiarla, la anterior queda inactiva con su motivo. La
    categoría de cada elemento es el mismo grupo de la ficha del punto (muro, losa, columna…) y no
    se guarda: se calcula de su clase y su nombre.
    **Qué medir, agrupar y filtrar** (curva S fase 3, 09-12-2026, bloque 16 del SQL): a la izquierda
    de la curva, **«Qué medir»** es un árbol **Disciplina › Categoría › Familia › Elemento** con
    casillas (y un buscador): lo marcado es lo que suman la curva, los indicadores y la tabla («Todo»
    y «Limpiar» marcan o quitan lo que muestra el filtro; el pie dice cuántas disciplinas, categorías
    y elementos y cuántos pesos quedaron marcados). La disciplina es la del modelo (la guardada en ⚙,
    o la sugerida por el nombre del archivo, y un aviso lo dice); la categoría, la de su clase y
    nombre; la familia, su tipo en el modelo; lo que no se ha leído del modelo queda en «Sin leer del
    modelo». **Agrupar por** (disciplina, nivel, categoría, familia o elemento) reparte lo ganado en
    **áreas apiladas** de colores (cada disciplina con su color fijo; las demás por su presupuesto en
    todo el proyecto, así no cambian al filtrar; más de ocho se juntan en «Otros») y arma la tabla
    **«Por …»** con presupuesto, planeado, ganado, % planeado, % ejecutado, SPI, una barra de avance
    con la marca de lo planeado y elementos ejecutados; clic en una fila deja solo ese grupo, doble
    clic además lo abre en el siguiente nivel (disciplina → categoría → familia → elemento). Arriba,
    **Torre** y **Nivel / piso** filtran todo (un filtro por piso deja por fuera lo no leído). **Medir
    en Cantidad** suma m³, m², ml o und en vez de pesos con la cantidad de cada elemento en su partida
    (la de la memoria de cantidades del Presupuesto, repartida entre las tareas como su costo); si lo
    marcado se mide en varias unidades (el concreto en m³ y la formaleta en m² de una columna) se
    escoge cuál, y solo cuentan las partidas medidas en ella (la tabla oculta los grupos sin cantidades
    en esa unidad y dice cuántos son). **Clic en un punto** de la curva ganada
    lista los elementos que avanzaron en ese periodo (antes → después y cuánto ganó cada uno). La
    tarjeta **«Por nivel / piso»** dibuja el corte de una torre con lo marcado: por piso, la barra del
    % ejecutado con el color del semáforo y la marca de lo planeado (o el SPI, o lo ganado), la línea
    ±0,00 sobre los sótanos (la cimentación, CIM o FUND, va debajo del sótano más profundo), y una
    tabla con SPI, estado y la tendencia de los últimos periodos; clic
    en un piso filtra toda la curva a ese piso (otro clic lo quita). **Resaltar en el modelo 3D** (en
    «Qué medir» y en la lista de un periodo) deja esos elementos (hasta 5.000) para el panel del visor
    de quien lo pidió y abre el visor con el modelo que más tiene; al abrir el panel Inspección 360°,
    carga los otros modelos, selecciona los elementos y acerca la cámara (el pedido se toma una sola
    vez y vence a los 30 minutos). El Excel suma la hoja «Por grupo» y, en cantidad, los encabezados
    con la unidad. No hay CPI (no se registra costo real).

**Cómo funciona**

- Datos: `supabase/inspeccion-360.sql` (tablas `i360_config`, `i360_puntos`,
  `i360_capturas`, `i360_fotos`, re-ejecutable, RLS sin políticas, sin `delete`; el bloque 2
  agrega a `i360_capturas` el giro de alineación `giro_grados` (−180 sin incluir a 180, en
  décimas; 0 = como salió de la cámara), `giro_por` y `giro_en`) y el bucket
  privado `i360-fotos` solo para la **copia temporal** de la foto: el navegador la sube allí
  con un enlace firmado (Vercel no deja pasar más de 4,5 MB), el servidor la copia a su
  carpeta del CDE con el token del usuario (nombre fijo, `If-None-Match: *`; un reintento
  nunca crea otro archivo) y la borra de Supabase. La miniatura (512 × 256) va en la base
  para listar fechas sin descargar fotos.
- Por decisión del 26-11-2026 las tablas son **propias por proyecto**; la unión con empresas,
  licencias, roles y estructura de Control de Obra (decisión D1 del plan) viene después.
- Capas como Realidad aumentada: `app/api/inspeccion-360/**` → `lib/inspeccion-360/routes.ts`
  → `service.ts` (reglas y permisos) + `validate.ts` → `store.ts` (Supabase o memoria).
  Reglas puras con pruebas: `codigos.ts`, `fechas.ts` (Bogotá, UTC−5), `jpeg.ts` (tamaño,
  fecha EXIF y proyección sin decodificar la foto), `camara.ts` (convención de la cámara del
  visor medida en la Fase 0).
- Visor 360: Photo Sphere Viewer (MIT). Fotos más anchas que lo que acepta la tarjeta de video
  se reducen en el navegador antes de mostrarlas.
- Comparación (`components/inspeccion-360/Comparador360.tsx`): dos visores en el mismo lugar;
  el de «después» se recorta con `clip-path` en la barra, así cada lado recibe sus propios
  clics. Las cámaras se siguen con `position-updated` / `zoom-updated` → `rotate()` / `zoom()`
  (Photo Sphere Viewer dispara el evento dentro de la misma llamada, así que una bandera corta
  el eco). El giro es `sphereCorrection.pan` de cada foto; se guarda con
  `PUT /api/inspeccion-360/capturas/<id>/giro` `{ giro, anterior }` (solo editores): el
  servidor actualiza solo si el giro guardado sigue siendo `anterior` (si no, 409
  `giro-conflicto` con el valor y el nombre de quien lo cambió). Crear capturas no escribe el
  giro, así que las subidas siguen funcionando aunque falte correr el bloque 2. Desde pantalla
  completa la pestaña manda `i360-guardar-giro` (postMessage, mismo origen) al panel, que
  llama al servidor con su token, recarga las fechas y contesta `i360-giro-guardado` con el
  giro que quedó guardado; el panel escucha hasta que la pestaña se cierra. Otra fecha elegida
  en la pestaña va como `i360-pedir-foto` (con las dos fotos en pantalla); el panel contesta
  `i360-avance` mientras descarga y `i360-foto-pedida` con la foto, su giro y la lista de
  fechas al día (`opcionesFecha` en `comparar.ts`; la pestaña la revisa con `opcionesFechaDe`,
  que solo acepta miniaturas JPEG en data URL). La lista desplegable con miniaturas está en
  `components/inspeccion-360/ElegirFecha.tsx`. Solo un choque
  (`giro-conflicto`) reemplaza el giro en pantalla por el de la otra persona; cualquier otro
  fallo lo deja «sin guardar» para reintentar. Reglas puras
  con pruebas en `lib/inspeccion-360/comparar.ts`. En
  pantalla completa cada foto va a lo sumo a 8192 px (dos texturas a la vez en la tarjeta de
  video); en el panel quedan en memoria a lo sumo 3 fotos descargadas.
- Recorrido (`lib/inspeccion-360/recorrido.ts`, reglas puras con pruebas): el rumbo es el
  azimut del modelo (antihorario desde +X, como `camara.ts`) hacia donde mira la foto en yaw 0
  (yaw de Photo Sphere Viewer: radianes, crece hacia la derecha, con el giro de la foto ya
  aplicado). Calibración: `rumbo = azimut(trípode → clic en el modelo) + yaw del clic en la
  foto`; un vecino va en `yaw = rumbo − azimut(trípode → vecino)` y `pitch` hacia el piso
  de su trípode. Al pasar de A a B: `yaw_B = yaw_A + rumbo_B − rumbo_A`. Los círculos son
  marcadores de `@photo-sphere-viewer/markers-plugin` (MIT, misma versión del visor). El
  enlace con la pestaña de pantalla completa de una foto vive en
  `components/inspeccion-360/enlacePantalla.ts` (la ficha se crea de nuevo en cada punto):
  la pestaña manda `i360-ir-a-punto` y el panel le manda cada foto nueva (`i360-foto`, con
  sus vecinos, «Volver» y las fechas del punto). Otra fecha elegida allí va como
  `i360-ver-fecha`: la ficha la abre también en el panel (la pestaña sigue al panel, como
  siempre) y avisa el avance o el error con `i360-estado`; si el panel tiene abierta una
  comparación, la foto solo va a la pestaña. Sin cambios en la base: `rumbo_grados` ya existía.
- Elementos del modelo: bloque 3 de `supabase/inspeccion-360.sql`, tabla
  `i360_punto_elementos` (punto, `model_id` = archivo del modelo, `ifc_guid` de 22 caracteres,
  clase, nombre, distancia, fuente `auto`/`manual`, quién y cuándo). El índice único parcial
  `(project_id, model_id, ifc_guid) where quitado_en is null` hace que **la base misma**
  impida un elemento activo en dos puntos. Quitar llena `quitado_en`, `quitado_por`,
  `quitado_motivo` y `quitado_a_mano` (no se borra). Los cambios van por la función
  `i360_asociar_elementos` (agrega, quita y pasa entre puntos en un solo paso, con un candado
  por proyecto; lo que está en otro punto y no viene en `mover` vuelve como conflicto).
  Rutas: `GET/POST /api/inspeccion-360/puntos/<id>/elementos` y
  `POST /api/inspeccion-360/elementos` (en qué punto está cada GUID). El cálculo de lo que se
  ve es puro y con pruebas en `lib/inspeccion-360/elementos.ts`: cajas del visor (metros,
  marco del visor, como los puntos), franja del piso (0,6 m abajo a 3,5 m arriba del piso del
  trípode), radio 8 m, y rayos del ojo a 15 puntos de cada caja (el más cercano, el centro,
  las caras y las esquinas); tapan solo las cajas delgadas (≤ 0,8 m) de muros, losas,
  columnas y cubiertas, porque la caja de un muro en diagonal es mucho más grande que el muro.
  Una puerta dentro de su muro no queda tapada por él. La lectura del visor
  (`components/inspeccion-360/modeloVisor.ts`) baja las cajas de cada versión de modelo una
  vez por sesión y las propiedades solo de lo cercano; el GUID sale como en Propiedades
  (propiedad IfcGUID o id externo). Si el bloque 3 no se ha corrido, la sección muestra el
  aviso de ejecutar el SQL y lo demás sigue funcionando.
- Colores por punto: `GET /api/inspeccion-360/elementos` da todos los elementos activos del
  proyecto con su punto; la paleta es `PALETA_PUNTOS` / `coloresDePuntos` en `elementos.ts`. El
  panel (`PanelInspeccion.tsx`) es el único que pinta el modelo: el verde de un punto que pide
  su ficha y los colores por punto pasan por una sola cola (cada trabajo devuelve a su color lo
  que pintó antes y uno superado por otro más nuevo no pinta), así no se borran entre sí. Los
  íconos con anillo se dibujan en un lienzo (`components/inspeccion-360/iconoColor.ts`).
- Elementos sobre la foto (`lib/inspeccion-360/proyeccion.ts`, reglas puras con pruebas): un
  punto del modelo se ve en `yaw = rumbo − azimut` (como el recorrido) y `pitch` hacia arriba o
  abajo de la cámara; las 12 aristas de la caja van como un solo camino partido en tramos para
  que se curven en la foto (marcadores `polyline` de Photo Sphere Viewer) y el número va entre
  el centro de la caja y su punto más cercano a la cámara. En la imagen, el yaw de pantalla es
  el de la imagen menos el giro guardado (`sphereCorrection.pan`, leído del código del visor):
  `u = ancho · (0,5 + (yaw + giro) / 2π)`. Las vistas para la IA (`VistasIA.tsx`) se arman en
  el navegador desde la foto ya descargada (leída a 4096 px de ancho): 8 vistas de 90°, 768 px,
  con los contornos y números dibujados. Las cajas salen del visor (`LectorModelo.cajas`).
- Elemento resaltado (`lib/inspeccion-360/resaltado.ts`, con pruebas): color según haya
  propuesta pendiente, cámara del visor en el trípode mirando al punto del número
  (`camaraHacia`, misma convención que «Ir al punto»), giro de la foto hacia ese punto (sin
  pasar de ±1,2 rad arriba o abajo) y texto de la etiqueta. La ficha (`FichaPunto.tsx`) guarda
  cuál está activo y lo avisa al panel; el panel lo pinta en la **misma cola** que los colores
  de base y recuerda el color de base de cada objeto para devolverlo al quitar el resaltado
  (si el mismo elemento solo cambia de color, se pinta encima sin pasar por el de base).
  Fase 2: `ElementosPunto.tsx` ya leía la selección del visor (para agregar o quitar);
  `elegidoEnModelo` decide si esa selección resalta un elemento, y la ficha lo activa sin
  mover la cámara. `centrarFila.ts` centra la fila dentro de su propia lista.
  Fase 3: las marcas de los elementos se arman con `marcasDeElementos` (`Visor360.tsx`), que
  también usa `Comparador360.tsx`. A la pestaña de pantalla completa (sin sesión de Trimble) el
  panel le manda por `postMessage` las marcas que calculó, el elemento resaltado y cada giro
  hacia él (numerados: `mirarNuevo` solo gira con uno nuevo, no al recibir otra vez la foto o
  un cambio de color); la pestaña revisa todo lo que recibe (`leerMarcasElemento`,
  `leerResaltado`) y un clic en un número vuelve al panel como `i360-elegir-elemento`
  (`enlacePantalla.ts`).
- Análisis con IA: bloque 4 de `supabase/inspeccion-360.sql` — `i360_analisis` (una fila por
  llamada: modelo, versión de instrucciones, estado ok/error/rechazado, tokens, costo en USD y
  pesos, respuesta cruda), `i360_resultados_ia` (por elemento: estado de la IA, propuesta,
  regla, motivo, seguridad, visibilidad, vista, evidencia, defecto y la decisión de la persona,
  que se llena una sola vez), `i360_estados` (historial de estados validados) y la vista
  `i360_estados_vigentes` (el último de cada elemento); la función `i360_validar_resultados`
  decide y registra en un solo paso y omite lo que otra persona ya decidió. Las vistas que vio
  la IA quedan en el bucket `i360-fotos` (`ia/<proyecto>/<análisis>/vista-n.jpg`). Reglas,
  instrucciones (`i360-estado-v1`) y esquema JSON en `lib/inspeccion-360/estados.ts`; cliente de
  la IA con imágenes en `lib/inspeccion-360/ia.ts`, con Claude o con Gemini (las mismas claves
  `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` y la TRM `PRESUPUESTO_IA_TRM` de Presupuesto). Con
  clave de Anthropic usa Claude Sonnet 5.5; solo con la de Gemini usa el modelo Gemini de
  Presupuesto (`PRESUPUESTO_IA_MODELO`) o `gemini-3.8-flash`, con el respaldo
  `PRESUPUESTO_IA_MODELO_RESPALDO` si Google falla; `I360_IA_MODELO` (`claude-…` o `gemini-…`)
  elige el modelo y con él el proveedor. Rutas:
  `GET /api/inspeccion-360/ia` (cupo), `GET/POST /api/inspeccion-360/capturas/<id>/analisis`,
  `GET /api/inspeccion-360/analisis/<id>/vistas/<n>`, `POST /api/inspeccion-360/resultados`
  (decisiones) y `GET /api/inspeccion-360/estados`. La pantalla es
  `components/inspeccion-360/AnalisisIA.tsx`. Las fotos van a Anthropic tal como se ven (aún
  sin difuminar rostros).
- Comparación (bloque 5 del SQL): `i360_analisis.captura_anterior_id` y `vistas_anteriores`,
  `i360_resultados_ia.cambio` (avanzo, igual, retrocedio, no_comparable). Con foto anterior las
  instrucciones son `i360-comparar-v1` (las de siempre + `SISTEMA_COMPARAR`) y el esquema
  `ESQUEMA_COMPARAR` exige el cambio; la foto anterior debe ser del mismo punto y más vieja. Sus
  vistas (512 px) van rotuladas «Vista n (anterior, fecha)» y quedan en el bucket como
  `anterior-n.jpg` (`GET …/analisis/<id>/vistas/<n>?cual=anterior`). Sin foto anterior el
  análisis no escribe esas columnas: la Fase B sigue funcionando aunque falte correr el bloque
  5. Historial: `GET /api/inspeccion-360/elementos/historial?modelId=…&guid=…`
  (`components/inspeccion-360/HistorialElemento.tsx`).
- Seguimiento de obra (`lib/inspeccion-360/seguimiento.ts`, reglas puras con pruebas;
  `GET /api/inspeccion-360/seguimiento?peso=50[&capturaId=…]`, pantalla
  `components/inspeccion-360/SeguimientoObra.tsx`). Lee el Presupuesto del mismo proyecto
  solo con GET por `lib/lecturas/presupuesto.ts` (`lineaBaseVigente`, `elementosConPartida`).
  Costo planeado de un elemento: por cada tarea de la línea base que hace una de sus partidas
  en su lugar (filtros de ubicación de la EDT), el costo de la tarea en esa partida repartido
  entre los elementos de la partida en ese lugar por su cantidad (o por conteo si ninguno tiene
  cantidad); valor planeado = ese costo × la fracción planeada a la fecha (`fraccionPlaneada`
  y el calendario de la línea base, como el valor ganado de Presupuesto). Estado a la fecha de
  una foto: el último validado desde una foto tomada hasta esa (de cualquier punto), o a mano
  hasta el fin de ese día. Fecha de la foto en hora de Bogotá. Sin SQL nuevo: usa
  `i360_estados` e `i360_punto_elementos` (elementos activos del punto hoy).
  `incluir=modelo` agrega el semáforo de cada elemento en la última foto de su punto
  (`Seguimiento.modelo()`, colores `PINTURA_SEMAFORO`) e `incluir=todo` los elementos de
  cada foto para el Excel (`tablasSeguimiento` → `exportarExcel` de `lib/presupuesto/excel.ts`).
- Curva S (`lib/inspeccion-360/curvaS.ts`, reglas puras con pruebas; `GET /api/inspeccion-360/curva-s`
  en `lib/inspeccion-360/curvaSServicio.ts`; pantalla `components/inspeccion-360/CurvaS.tsx` con
  recharts). El servidor manda una sola vez la línea base sin tareas (fechas, total y calendario) y,
  por cada elemento con costo, sus aportes `[costo, es, ef]` (de `aportesPorElemento`) y sus
  estados validados `[instante, estado, %]` en el orden en que cuentan (los de una foto anulada no
  cuentan). El navegador suma: planeado con `fraccionPlaneada` y el `Medidor` de la línea base,
  ganado con `pctDeEstado`, cronograma ganado con `Medidor.horaGanada` y proyección = la curva
  planeada estirada por el SPI del cronograma ganado (la gráfica llega como máximo al doble de la
  duración de la línea base). Cambiar el periodo, el corte o el peso no vuelve a pedir nada al
  servidor (así tampoco lo harán los filtros de la fase 3). Sin SQL nuevo.
- Datos del modelo (`lib/inspeccion-360/datosModelo.ts`, reglas puras con pruebas; servidor en
  `lib/inspeccion-360/datosModeloServicio.ts`; rutas `GET/POST /api/inspeccion-360/datos-modelo`,
  `POST …/datos-modelo/pisos` y `POST …/datos-modelo/disciplinas`; pantalla
  `components/inspeccion-360/DatosModelo.tsx`). Bloque 15 del SQL: `i360_elementos_modelo` (una fila
  por proyecto + modelo + IFCGUID con modelo, clase, nombre, tipo, caja, torre, piso, quién y cuándo se
  leyó; leer otra vez la actualiza con el mismo id) e `i360_modelos` (disciplina vigente de cada modelo,
  versión y motivo; nada se borra). El navegador ubica los GUID con `MapaGuids` y lee propiedades
  (250 por llamada) y cajas (1.000) con `leerDatosDeElementos` en `modeloVisor.ts`; el tipo es el
  `ObjectType` del IFC o, sin él, una propiedad «Family and Type»/«Tipo». Manda tandas de hasta 500;
  el servidor les da el piso con `franjasDePisos` (`franjaDelPiso` solo con las referencias) y
  `pisoDeElemento` (`enFranja`; gana el piso con contorno; entre dos torres sin contorno no adivina) y
  cuenta nuevos / cambiados / iguales (`planGuardado`). `pisosDesactualizados` compara el piso guardado
  con el de hoy para «Actualizar pisos». Disciplina sugerida: `sugerirDisciplina` (siglas y palabras del
  nombre del archivo); guardar exige la versión vista (si otra persona la cambió, 409).
- Curva S fase 3 (`lib/inspeccion-360/curvaSGrupos.ts` y `curvaS.ts`, reglas puras con pruebas;
  pantallas `CurvaS.tsx`, `CurvaSArbol.tsx`, `CurvaSNiveles.tsx` y `curvaSUi.tsx`). El servidor añade a
  cada elemento `nombre`, `categoria` (`familiaDe`), `tipo`, `leido`, `torre` y `piso` de
  `i360_elementos_modelo` (sin leer, clase y nombre de su punto 360°), y a cada aporte la cantidad y la
  unidad (`[costo, es, ef, cantidad, unidad]`: la cantidad del elemento en su partida × el costo del
  aporte ÷ su costo en esa partida; la unidad, la de `presupuesto_mediciones` leída con
  `LecturaPresupuesto.mediciones`); más `modelos` (disciplina guardada o sugerida, `modelosCurva`) y
  los nombres de las torres. En el navegador: `arbolCurva`, `buscarEnArbol`, `agruparCurva` (orden
  por disciplina, por nivel con `compararPisos` o por presupuesto), `coloresDeGrupos`, `bandasCurva`,
  `filtrarCurva`; `indicadoresCurva` (los indicadores al corte de un grupo), `serieGanada` (la franja
  de un grupo), `avanzaronEntre` (clic en un punto), `unidadesDe` y `enCantidad` (aportes en cantidad).
  Las áreas apiladas son áreas de rango `[abajo, arriba]` calculadas aquí (no el apilado de recharts,
  que bajaría a cero después del corte). Bloque 16 del SQL: `i360_vistas` (una fila por proyecto y
  persona con título, elementos ≤ 5.000, creado y `tomada`; nada se borra): `POST
  /api/inspeccion-360/vistas` la deja (`pedirVista`, cualquier miembro, solo para sí mismo) y `POST
  …/vistas/tomar` la toma una vez con un PATCH condicionado a `tomada=is.null`; el panel la cumple
  con `resaltarElementos` (`cargarModelos`, `ubicarElementos`, `setSelection` y `setCamera`).
- Mapa del piso (`lib/inspeccion-360/mapa.ts`, reglas puras con pruebas; pantalla
  `components/inspeccion-360/MapaPiso.tsx`): `planoDelPiso` toma de las cajas de todos los
  modelos cargados (`LectorModelo.planta`, la misma lectura de geometría de la asociación) las
  losas con su cara de arriba entre 0,4 m bajo y 0,15 m sobre el piso del trípode (más delgadas
  de 0,6 m y de 1 m² o más) y los muros que corta el plano a 1,2 m (delgados en planta,
  ≤ 0,8 m), dentro de los puntos del piso más 4 m; a lo sumo 2.500 de cada uno. Radar: azimut
  = rumbo − yaw y ángulo horizontal según el zoom de Photo Sphere Viewer (90° a 30° en
  vertical) y la proporción de la pantalla. La cámara llega al mapa por un `CanalVista` (solo el
  mapa se vuelve a dibujar al girar la foto). La pestaña de pantalla completa recibe el mapa en
  `i360-foto` / `i360-comparar` y sus cambios en `i360-mapa`; la de comparación pide el punto
  con `i360-ir-a-punto`. Sin SQL nuevo.
- Plano de fondo (bloque 6 de `supabase/inspeccion-360.sql`, tabla `i360_planos`: torre, piso,
  origen visor/archivo, imagen JPEG en el bucket `i360-fotos` como `planos/<proyecto>/<plano>.jpg`,
  `calibracion` jsonb, `activo` con índice único parcial por piso, `version`, sin `delete`).
  Calibración (`lib/inspeccion-360/plano.ts`, con pruebas): similitud de dos puntos con números
  complejos, `w = a·z + b` con `z = x − i·y` (modelo, y volteada) y `w = u + i·v` (píxeles);
  `anguloEnImagen` gira el radar y `recorteDe` elige la zona de los puntos. Vista del visor
  (`components/inspeccion-360/planoVisor.ts`): `getSnapshot` de la vista tal como la dejó la persona (sin mover la cámara) y
  `recortarImagen` para el área marcada. PDF con `pdfjs-dist`;
  todo se convierte en el navegador a JPEG de ≤ 3000 px por lado y ≤ 2,5 MB (el límite de Vercel para el envío es 4,5 MB). Rutas:
  `GET/POST /api/inspeccion-360/planos?torre=&piso=` (sin torre ni piso: todos los planos vigentes), `PUT /api/inspeccion-360/planos/<id>`
  (calibrar, con versión) y `GET /api/inspeccion-360/planos/<id>/imagen`. Pantalla
  `components/inspeccion-360/PlanoPiso.tsx`; lista de pisos `components/inspeccion-360/PlanosPisos.tsx`
  (`pisosDelProyecto` / `pisosPendientes` en `mapa.ts`). Sin el bloque 6, el mapa sigue con el plano aproximado.
- Acciones (bloque 7 de `supabase/inspeccion-360.sql`, tabla `i360_acciones` con llaves al punto y a la
  captura, sin `delete`): reglas puras en `lib/inspeccion-360/acciones.ts` (listas, validación, permisos,
  vencida), servicio `accionesDePunto` / `crearAccion` / `editarAccion` / `anularAccion`; rutas
  `GET/POST /api/inspeccion-360/puntos/<id>/acciones`, `PUT /api/inspeccion-360/acciones/<id>` y
  `POST …/acciones/<id>/anular`; `GET /api/inspeccion-360/miembros` ahora también para editores (el
  destinatario). Pantalla `components/inspeccion-360/AccionesFoto.tsx` (`useAccionesFoto` con una
  «fuente»: el panel llama al servidor y la pestaña pide al panel con `i360-accion` /
  `i360-accion-hecha`); los pines son marcadores de Photo Sphere Viewer (`htmlPin` en `Visor360.tsx`).
- Íconos con `viewer.addIcon` (imágenes PNG embebidas) y clic con `viewer.onIconPicked`
  (`providedId`), comprobados en la Fase 0; `removeIcon` siempre con la lista de `getIcon`.

**Pendiente**: difuminar rostros antes de enviar las fotos a la IA; actividades por elemento
(levante, pañete, estuco, pintura) ligadas a las partidas de Presupuesto y al % de avance;
análisis por lotes; que una posible no conformidad pase a NC de Control de Obra; asociar todos los puntos de un
piso de una vez, el recorrido dentro de «Comparar fechas»
(pasar al vecino con las dos fechas a la vez), la página del menú del proyecto y la unión con
Control de Obra (fases siguientes del plan).

### Validar la foto antes que los elementos (14-12-2026, SQL bloque 17)

Regla del dueño para el avance: **foto validada → elemento validado → corte**.

- **Quién valida**: los administradores del proyecto y los **inspectores** que ellos marcan en
  **⚙ → Proyecto, editores e inspectores**. Los editores siguen creando puntos, subiendo fotos y
  pidiendo el análisis con IA, pero no validan.
- **Validar la foto**: en la lista de fotos de la ficha del punto, cada foto lista dice
  «✓ Validada por … el DD-MM-AAAA HH:MM» o «Sin validar: sus estados no cuentan en el avance».
  El inspector pulsa **✓ Validar foto**, escribe una nota si quiere y confirma con **Sí,
  validar**. La validación **no se deshace** (la foto se puede anular con su motivo, como
  siempre); una foto que se está subiendo, con error o anulada no se valida.
- **Validar los elementos**: en la revisión de la IA, «Aceptar», «Corregir» y «Aceptar todas»
  solo aparecen cuando la foto está validada; antes sale el aviso «Primero valide esta foto…».
  El cambio a mano del estado y el % (historial del elemento) también lo hace un inspector y
  queda con la **última foto validada del punto** como evidencia; si el punto no tiene ninguna,
  no se guarda.
- **Base de datos** (`supabase/inspeccion-360.sql`, bloque 17): columnas `inspectores` en
  `i360_config` y `validada_en`, `validada_por`, `validada_por_nombre`, `validacion_nota` en
  `i360_capturas`; un disparador impide quitar o cambiar la validación y otro rechaza cualquier
  estado nuevo de un elemento que no venga de una foto lista y validada; la función
  `i360_validar_resultados` salta las propuestas de fotos sin validar (`sin_foto`). Los
  estados guardados antes no se tocan.
- Código: `validarCaptura`, `validarResultados` y `cambiarEstado` en
  `lib/inspeccion-360/service.ts`; ruta `POST /api/inspeccion-360/capturas/<id>/validar`;
  pantallas `FichaPunto.tsx`, `AnalisisIA.tsx` y `ConfigInspeccion.tsx`.

## Cómo funciona (común a ambas extensiones)

- **Frontend**: Next.js (App Router) + React, usando el paquete oficial
  `trimble-connect-workspace-api` para detectar que la app corre embebida
  dentro de Trimble Connect y obtener el proyecto activo. Los graficos usan
  `recharts`.
- **Backend**: API routes de Next.js (funciones serverless en Vercel) que
  llaman a la API REST de Trimble Connect, recorren el arbol de carpetas y
  devuelven los datos ya agregados. Aqui vive tambien el cache en memoria.
- **Autenticacion**: la extension NO implementa un flujo OAuth Authorization
  Code propio. Se apoya en el metodo que el SDK expone justamente para
  extensiones de confianza embebidas en un proyecto:
  [`API.extension.requestPermission("accesstoken")`](https://components.connect.trimble.com/trimble-connect-workspace-api/interfaces/ExtensionAPI.html#requestPermission).
  Trimble Connect ya gestiona la sesion del usuario dentro del iframe; al
  llamar este metodo se le pide consentimiento al usuario y, si lo acepta,
  Trimble Connect entrega (y renueva automaticamente) un access token de ese
  usuario, valido para llamar la API REST. Esto esta confirmado contra la
  documentacion oficial:
  - Guia de autenticacion general: https://developer.trimble.com/docs/connect/getting_started
  - Guia de extensiones: https://developer.trimble.com/docs/connect/guides/extend/
  - Referencia del Workspace API: https://components.connect.trimble.com/trimble-connect-workspace-api/index.html

  Por eso las variables `TRIMBLE_CLIENT_ID` / `TRIMBLE_CLIENT_SECRET` de la
  app OAuth registrada ("apibasedatos") **no son necesarias para que las
  extensiones funcionen** dentro de Trimble Connect. Se dejan documentadas en
  `.env.example` unicamente por si en el futuro se quiere agregar un flujo
  OAuth independiente (uso fuera de Trimble Connect, Postman, acceso no
  interactivo, etc.). El Client Secret nunca va en el codigo ni en git.
  Cada extension tiene su propio consentimiento: al abrir "Validacion" por
  primera vez Trimble Connect vuelve a pedir autorizacion.
- **Region del proyecto**: cada proyecto de Trimble Connect vive en una
  region especifica (US, EU, UK, AP...). El backend resuelve automaticamente
  el host regional correcto combinando `GET /projects/me` (que indica la
  `location` del proyecto) con `GET /regions` (que mapea esa `location` al
  host de API correspondiente), sin necesidad de configuracion manual.
- **Recorrido de carpetas**: se usa `GET /folders/{id}/items` de forma
  recursiva desde la carpeta raiz del proyecto (`rootId`), sin limite de
  profundidad, paginando con el header `Range` que expone la API. El tamano,
  fecha y usuario de cada archivo que devuelve ese endpoint ya corresponden a
  su version mas reciente (un archivo con varias versiones sigue siendo una
  sola fila), por lo que no se hace una llamada adicional por archivo a
  `/files/{id}/versions`.
- **Cache**: el resultado del recorrido se cachea en memoria en el servidor
  por proyecto durante 8 minutos (`lib/cache.ts`); pasado ese tiempo el
  proyecto se vuelve a recorrer. En Vercel esto significa que una misma
  instancia "tibia" reutiliza el resultado; un cold start lo recalcula. Es
  intencionalmente simple (sin Redis para el caché del recorrido).
- **Proyectos grandes (miles de archivos)**: el recorrido usa un pool de 16
  llamadas en paralelo (en vez de esperar de a lotes fijos, cada llamada que
  termina recoge inmediatamente la siguiente carpeta pendiente), y esta
  particionado en pasos de ~8 segundos (`CRAWL_BUDGET_MS` en `lib/cache.ts`)
  para no arriesgar el limite de duracion de las funciones serverless de
  Vercel. Mientras el recorrido no termina, las rutas responden `202` con el
  progreso (archivos y carpetas ya visitados), y el frontend
  (`lib/apiClient.ts`) reintenta automaticamente cada ~1.2s mostrando ese
  progreso ("N archivos encontrados..."), hasta que el recorrido completo
  queda cacheado.

## Visor de Trimble Connect

El boton "Abrir" del listado de archivos (en ambas extensiones) abre el
archivo en una pestaña nueva usando el visor web de Trimble Connect:

- Archivos 3D (RVT, IFC, SKP, NWD/NWC, DGN, DWG, STEP, OBJ, FBX, glTF, etc. -
  ver `THREE_D_EXTENSIONS` en `lib/format.ts`):
  `https://web.connect.trimble.com/projects/{projectId}/viewer/3d?modelId={fileId}&versionId={versionId}`
  (segun la seccion "Query parameters" de la documentacion del Workspace API).
- Cualquier otro archivo (PDF, DOCX, XLSX, imagenes, etc.):
  `https://web.connect.trimble.com/projects/{projectId}/viewer/2D?id={fileId}&version={versionId}`
  (confirmado contra una URL real copiada de una sesion de Trimble Connect).

Si encuentras un tipo de archivo 3D que se abre en el visor equivocado,
solo hay que agregar su extension a `THREE_D_EXTENSIONS` en
[`lib/format.ts`](lib/format.ts).

## Estructura del proyecto

```
app/
  page.tsx                    Pagina informativa (no es una extension)
  extension/                  Resumen Archivos (pagina embebida)
  validacion/                 Validacion (pagina embebida)
  graficos/                   Graficos de Modelos (pagina embebida en el visor 3D)
  propiedades/                Propiedades: catalogo (proyecto) y formulario (visor 3D); visor/ = respaldo solo visor
  api/summary, api/files      API de Resumen Archivos
  api/tree                    Arbol de carpetas (pestaña "Estructura de Carpetas")
  api/folder-permissions      Permisos (directos/heredados) de una carpeta
  api/permissions-audit       Auditoria de permisos de todo el proyecto (pestaña)
  api/graficos/psets          Lectura de bibliotecas de propiedades (Graficos de Modelos)
  api/graficos/propiedades    Lectura de los atributos de Propiedades para Graficos (solo lectura)
  api/propiedades/            Definiciones (CRUD), consulta y upsert de valores por IFCGUID
  api/validacion/config       GET/PUT de la configuracion por proyecto
  api/validacion/analyze      Ejecuta el analisis (boton "Analizar")
  api/validacion/results      Pagina de resultados (con filtros)
  api/validacion/export       Descarga .xlsx / .csv
  api/validacion/duplicates         Pagina de grupos duplicados (con filtros)
  api/validacion/duplicates/export  Descarga .xlsx / .csv de duplicados
components/
  ExtensionShell.tsx          Conexion con Trimble Connect (compartida)
  Dashboard.tsx, ...          Resumen Archivos
  folderTree/                 Estructura de Carpetas: arbol, fila, panel de permisos
  permissionAudit/            Auditoria de Permisos: tarjetas, lista, hook de estado
  validacion/                 Validacion: configuracion, probador, resultados, duplicados
  graficos/                   Graficos de Modelos: conexion con el visor, modelos, datos, graficos
  propiedades/                Propiedades: conexion (proyecto/visor), catalogo, formulario, fecha DD-MM-AAAA
lib/
  trimbleApi.ts, walkProjectTree.ts, cache.ts   API REST y recorrido (compartidos)
  folderTree.ts                Construye el arbol anidado + colores por nivel (server)
  folderTreeClient.ts          Aplanado para react-window, busqueda, localStorage (cliente)
  permissions.ts                Resuelve permisos directos/heredados de una carpeta
  permissionAudit.ts           Recorrido resumible + clasificacion para la auditoria
  access.ts                   Comprueba que el token sea de un miembro del proyecto
  validacion/                 Analizador, configuracion, filtros, exportacion,
                              duplicados, almacenamiento (Supabase o Upstash Redis) y pruebas
  graficos/                   Lectura del visor 3D, datos en comun, agregacion, bibliotecas
                              de propiedades, atributos de Propiedades, informe PDF (con pruebas)
  propiedades/                IFCGUID, valores y fechas, formulario (mixtos), servicio, almacenamiento
                              (Supabase o memoria), cliente HTTP y lectura de la seleccion (con pruebas)
  psetApi.ts                  Cliente del servicio Property Set de Trimble Connect (servidor)
public/
  manifest.json, icon.svg                       Resumen Archivos
  manifest-validacion.json, icon-validacion.svg Validacion
  manifest-graficos.json, icon-graficos.svg     Graficos de Modelos
  manifest-propiedades.json, icon-propiedades.svg  Propiedades (proyecto + visor 3D)
  manifest-propiedades-visor.json                  Propiedades, respaldo solo para el visor 3D
supabase/
  validacion_config.sql       Tabla de Validacion
  propiedades.sql             Tablas, vista y funcion de Propiedades
```

## Configurar y desplegar en Vercel

1. **Sube este repositorio a GitHub** y conectalo a un nuevo proyecto en
   Vercel (Import Project → selecciona el repo). Vercel detecta Next.js
   automaticamente, no requiere configuracion adicional.

2. **Base de datos para "Validación" (una sola vez).** La configuración de
   nomenclatura se guarda en Supabase (o, alternativamente, en Upstash Redis):
   - En Vercel, abre el proyecto → **Storage** → **Create Database** →
     **Supabase** (el plan gratuito alcanza), y luego **Connect to Project** para
     conectarla a este proyecto (entornos Production y Preview).
   - Vercel agrega solo las variables (`SUPABASE_URL` o `NEXT_PUBLIC_SUPABASE_URL`,
     y `SUPABASE_SERVICE_ROLE_KEY`). La clave de servicio se usa únicamente en el
     servidor y no llega al navegador.
   - **Crea la tabla** (una sola vez): en Supabase → **SQL Editor**, pega y
     ejecuta el contenido de [`supabase/validacion_config.sql`](supabase/validacion_config.sql).
     La tabla queda con RLS activado y sin políticas: solo el servidor (clave de
     servicio) puede leer o escribir en ella.
   - **Vuelve a desplegar** (Deployments → ⋯ → Redeploy) para que el código lea
     las variables. Sin esto, «Validación» muestra "La base de datos de
     configuración no está conectada" (Resumen Archivos no la necesita).
   - **Para "Propiedades"**, ejecuta también, una sola vez,
     [`supabase/propiedades.sql`](supabase/propiedades.sql) en el mismo SQL
     Editor. Usa las mismas variables, así que no hay nada más que configurar.
     "Propiedades" requiere Supabase: no funciona con Upstash Redis.
   - *Alternativa:* Upstash Redis (Marketplace → **Upstash → Redis**). Agrega
     `KV_REST_API_URL` y `KV_REST_API_TOKEN` (o `UPSTASH_REDIS_REST_URL` /
     `UPSTASH_REDIS_REST_TOKEN`) y no necesita crear tablas. Si hay ambas, se usa
     Supabase.

3. **Variables de entorno opcionales** (Project Settings → Environment
   Variables). No son necesarias para que las extensiones funcionen (ver
   seccion de autenticacion arriba), pero si quieres dejarlas configuradas
   para uso futuro:

   | Variable | Valor |
   |---|---|
   | `TRIMBLE_CLIENT_ID` | `31d42c3e-aacc-492e-a3a1-fd9903ae2c50` |
   | `TRIMBLE_CLIENT_SECRET` | (el Client Secret de la app "apibasedatos"; ponlo solo en Vercel, nunca en el repo) |
   | `TRIMBLE_REDIRECT_URI` | `https://trimble-docs.vercel.app/api/auth/callback` (o la que definas) |

4. **Despliega.** ✅ Ya desplegado: el dominio de produccion es
   `https://trimble-docs.vercel.app`.

5. **URLs que dependen del dominio final.** ✅ Ya hecho:
   [`public/manifest.json`](public/manifest.json) y
   [`public/manifest-validacion.json`](public/manifest-validacion.json)
   apuntan a `https://trimble-docs.vercel.app` (campos `url`, `icon`, `infoUrl`).

6. **⚠️ Recordatorio importante — Callback URL en el Trimble Developer
   Console:** la app OAuth "apibasedatos" (Client ID
   `31d42c3e-aacc-492e-a3a1-fd9903ae2c50`) esta registrada hoy con las
   callback URLs `https://oauth.pstmn.io/v1/callback` y `http://localhost`
   (usadas para pruebas con Postman/local). **Pendiente**: entra al Trimble
   Developer Console y agrega la URL de callback de produccion
   `https://trimble-docs.vercel.app/api/auth/callback`, o escribe a
   connect-support@trimble.com si necesitas que agreguen una nueva callback
   URL a la app ya registrada. Esto solo es relevante si en el futuro
   implementas el flujo OAuth Authorization Code completo; las extensiones tal
   como estan entregadas no lo necesitan para funcionar.

## Registrar las extensiones en Trimble Connect

Repite estos pasos por cada extensión (necesitas ser administrador del proyecto):

1. Abre el proyecto en Trimble Connect for Browser.
2. Ve a **Configuracion del proyecto → Apps & Capabilities**.
3. Selecciona **+ Add Custom** (arriba de la lista).
4. En **Capability Manifest URL**, escribe la URL del manifiesto:

   | Extensión | URL del manifiesto |
   |---|---|
   | Resumen Archivos | `https://trimble-docs.vercel.app/manifest.json` |
   | Validación | `https://trimble-docs.vercel.app/manifest-validacion.json` |
   | Gráficos de Modelos | `https://trimble-docs.vercel.app/manifest-graficos.json` |
   | Propiedades | `https://trimble-docs.vercel.app/manifest-propiedades.json` |
   | Presupuesto | `https://trimble-docs.vercel.app/manifest-presupuesto.json` |
   | Manuales | `https://trimble-docs.vercel.app/manifest-manuales.json` |
   | Compras y Contratación | `https://trimble-docs.vercel.app/manifest-compras.json` |
   | Control de Obra | `https://trimble-docs.vercel.app/manifest-control-obra.json` |
   | Requisitos BIM (LOIN) | `https://trimble-docs.vercel.app/manifest-loin.json` |
   | Realidad aumentada | `https://trimble-docs.vercel.app/manifest-ra.json` |
   | Publicar entre proyectos | `https://trimble-docs.vercel.app/manifest-publicar.json` |
   | Inspección 360° (menú del proyecto) | `https://trimble-docs.vercel.app/manifest-inspeccion-360.json` |
   | Inspección 360° (panel del visor) | `https://trimble-docs.vercel.app/manifest-inspeccion-360-visor.json` |
   | Flujo de aprobación (ejecutar antes `supabase/flujo-aprobacion.sql`) | `https://trimble-docs.vercel.app/manifest-flujo-aprobacion.json` |

5. Selecciona **Add**. La extensión deberia aparecer en el menu lateral del
   proyecto, junto a las demas (Resumen Archivos con icono de carpeta azul;
   Validación con un documento con marca de verificación). Si no aparece,
   recarga la pestaña de Trimble Connect.
   **Gráficos de Modelos** no aparece en el menú lateral: aparece con
   categoría *3D Viewer*. Abre un modelo en el visor 3D y elígela en el
   panel de extensiones del visor.
   **Propiedades** aparece en los dos lugares con un solo manifiesto: el
   catálogo en el menú lateral y el formulario en el panel de extensiones
   del visor 3D. Si no aparece en el visor, instala además
   `https://trimble-docs.vercel.app/manifest-propiedades-visor.json` desde
   la configuración de extensiones del visor.
   **Presupuesto** funciona igual: el presupuesto en el menú lateral y la
   asociación de partidas en el visor (respaldo:
   `https://trimble-docs.vercel.app/manifest-presupuesto-visor.json`).
   **Requisitos BIM (LOIN)** también: los requisitos en el menú lateral y la
   asociación con los modelos en el visor (respaldo:
   `https://trimble-docs.vercel.app/manifest-loin-visor.json`).
   **Realidad aumentada** igual: los modelos preparados en el menú lateral y
   la preparación en el visor (respaldo:
   `https://trimble-docs.vercel.app/manifest-ra-visor.json`).
6. Al abrir Resumen Archivos o Validación por primera vez, Trimble Connect
   pedira tu consentimiento para que la extension pueda leer el access token
   del usuario actual (esto es lo que permite leer los documentos del
   proyecto). Acepta el mensaje para que el panel cargue los datos. Gráficos
   de Modelos solo pide este consentimiento cuando se usan las bibliotecas de
   conjuntos de propiedades; para lo demás lee lo que ya está cargado en el
   visor.

Si en algun momento quieres revocar el permiso, puedes hacerlo desde la
configuracion de la extension dentro del proyecto.

## Desarrollo local

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # pruebas del analizador de nomenclatura (35+ casos)
```

Las paginas `/extension`, `/validacion`, `/graficos` y `/propiedades` (estas dos
también dentro del visor 3D) solo funcionan correctamente
**embebidas dentro de un iframe de Trimble Connect** (usan `window.parent`
para comunicarse via `postMessage`). Abrirlas directamente en el navegador
mostrara un mensaje indicando que deben abrirse desde dentro de Trimble
Connect; para probar cambios de verdad, hay que desplegar (o exponer el
`localhost` con una herramienta como ngrok) y registrar esa URL como
manifiesto temporal de prueba.

Para "Validación", en `npm run dev` sin variables de base de datos la
configuración se guarda en memoria (se pierde al reiniciar el servidor); para
probar la base de datos real, copia `.env.example` a `.env.local` y completa las
variables de Supabase (o de Upstash).

## Limitaciones conocidas / decisiones de diseño

- El cache del recorrido (8 minutos) vive en memoria del proceso serverless; no
  es compartido entre instancias frias de Vercel. Si una pagina de resultados
  cae en otra instancia, esa instancia vuelve a recorrer el proyecto (con
  indicador de progreso). La configuracion de "Validación" **no** tiene este
  problema: está en Redis.
- El cache se guarda por `projectId` (no por usuario), asumiendo el modelo
  de permisos por defecto de Trimble Connect donde todos los miembros del
  proyecto ven todos los archivos salvo restriccion explicita de carpeta.
- La extension siempre opera sobre el proyecto abierto en ese momento; no
  hay selector de proyectos.
- "Gráficos de Modelos" solo puede leer los modelos **cargados** en el visor
  (así funciona el Workspace API). Un modelo grande (decenas de miles de
  objetos) tarda en leerse la primera vez, porque las propiedades se piden al
  visor en lotes de 250.
- En modelos exportados desde Revit/Navisworks (NWC/NWD), el visor también
  entrega como "objetos" los nodos de la jerarquía (archivo, nivel,
  categoría, familia...). Si esos nodos tienen el dato elegido como
  categoría (p. ej. un "Name"), también se cuentan. Los datos de cantidades
  (longitud, área, volumen) normalmente solo los tienen los elementos
  reales, así que las sumas no se ven afectadas.
- "Validación" no restringe la pantalla de configuración por rol (cualquier
  miembro del proyecto puede guardarla); la última en guardar gana.
- Las exportaciones se descargan como archivo desde el navegador; si Trimble
  Connect embebiera la extensión en un iframe con `sandbox` sin
  `allow-downloads`, el navegador podría bloquear la descarga.
- "Duplicados" agrupa por **nombre exacto** (con extensión); no detecta
  archivos renombrados ni compara el contenido. "Probable vigente" se basa
  solo en la fecha de modificación que reporta Trimble Connect, no en
  metadatos ni propiedades personalizadas del archivo - es una sugerencia
  para que el equipo decida, no una verificación de contenido.
