-- Servicio de datos de "Inspección 360°": puntos de captura ubicados en el modelo 3D y las
-- fotos 360° de cada punto por fecha. Ejecútalo en Supabase → SQL Editor. Es seguro volver a
-- ejecutarlo: no borra datos.
--
-- Primera etapa (decisión del dueño del 26-11-2026): tablas propias por proyecto de Trimble
-- Connect. La unión con las empresas, licencias, roles y estructura de obra de Control de Obra
-- (decisión D1 del plan) se hace más adelante sin perder estos datos.
--
-- Solo el servidor de la app (clave de servicio) lee y escribe: RLS activado sin políticas.
-- Nada se borra: un punto se desactiva y una captura se anula, siempre con motivo.
-- El archivo oficial de cada foto está en el CDE de Trimble Connect (carpeta "Inspección 360");
-- el bucket "i360-fotos" solo guarda la copia temporal mientras se sube al CDE.

-- ================================================================ bloque 1: puntos y fotos

create table if not exists public.i360_migraciones (
  bloque      integer     primary key,
  descripcion text        not null,
  aplicado    timestamptz not null default now()
);

-- Configuración por proyecto: el código corto del proyecto (MAL) con que empiezan los códigos de
-- los puntos, el nombre de la carpeta raíz en el CDE y quiénes, además de los administradores
-- del proyecto, crean puntos y suben fotos.
create table if not exists public.i360_config (
  project_id       text        primary key check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  codigo_proyecto  text        check (codigo_proyecto ~ '^[A-Z0-9]{2,6}$'),
  carpeta_nombre   text        not null default 'Inspección 360' check (char_length(btrim(carpeta_nombre)) between 1 and 120),
  editores         text[]      not null default '{}',
  version          integer     not null default 1,
  actualizado      timestamptz not null default now(),
  actualizado_por  text
);

-- Un punto fijo donde va el trípode. El código (PROYECTO-TORRE-PISO-UNIDAD-Cnn) nunca se reutiliza.
-- x, y, z: posición del trípode en el visor 3D de Trimble, en metros (marco del visor, con la
-- ubicación del modelo aplicada); z ya incluye la altura del trípode. rumbo_grados: dirección,
-- antihoraria desde el eje X del modelo, que queda en el centro de la foto (null mientras no se
-- calibre).
create table if not exists public.i360_puntos (
  id                 uuid          primary key,
  project_id         text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  codigo             text          not null check (codigo ~ '^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,10}-C[0-9]{2}$'),
  torre              text          not null check (torre ~ '^[A-Z0-9]{2,6}$'),
  piso               text          not null check (piso ~ '^[A-Z0-9]{2,6}$'),
  unidad             text          not null check (unidad ~ '^[A-Z0-9]{2,10}$'),
  numero             integer       not null check (numero between 1 and 99),
  espacio            text          not null default '' check (char_length(espacio) <= 120),
  zona               text          not null default '' check (char_length(zona) <= 120),
  referencia_fisica  text          not null default '' check (char_length(referencia_fisica) <= 500),
  model_id           text          not null check (char_length(model_id) between 1 and 64),
  version_id         text,
  x                  numeric(16,4) not null,
  y                  numeric(16,4) not null,
  z                  numeric(16,4) not null,
  altura_m           numeric(4,2)  not null default 1.50 check (altura_m between 0.50 and 2.50),
  rumbo_grados       numeric(6,2)  check (rumbo_grados >= 0 and rumbo_grados < 360),
  estado             text          not null default 'activo' check (estado in ('activo', 'inactivo')),
  motivo             text          not null default '' check (char_length(motivo) <= 1000),
  version            integer       not null default 1,
  creado             timestamptz   not null default now(),
  creado_por         text          not null,
  creado_por_nombre  text          not null default '',
  actualizado        timestamptz   not null default now(),
  actualizado_por    text,
  unique (project_id, codigo),
  unique (project_id, id),
  check (estado = 'activo' or btrim(motivo) <> '')
);
create index if not exists i360_puntos_proyecto on public.i360_puntos (project_id, torre, piso, unidad, numero);

-- Una visita al punto en una fecha: la foto 360 que se tomó allí y lo que anotó el inspector.
create table if not exists public.i360_capturas (
  id                 uuid        primary key,
  project_id         text        not null,
  punto_id           uuid        not null,
  tomada_en          timestamptz not null,
  observaciones      text        not null default '' check (char_length(observaciones) <= 4000),
  estado             text        not null default 'subiendo' check (estado in ('subiendo', 'lista', 'error', 'anulada')),
  motivo             text        not null default '' check (char_length(motivo) <= 1000),
  inspector_id       text        not null,
  inspector_nombre   text        not null default '',
  creado             timestamptz not null default now(),
  actualizado        timestamptz not null default now(),
  actualizado_por    text,
  unique (project_id, id),
  foreign key (project_id, punto_id) references public.i360_puntos (project_id, id),
  check (estado <> 'anulada' or btrim(motivo) <> '')
);
create index if not exists i360_capturas_punto on public.i360_capturas (project_id, punto_id, tomada_en desc);

-- El archivo de una captura. La miniatura (JPEG pequeño en base64) se hace en el navegador al
-- subir, para listar las fechas sin descargar las fotos completas.
create table if not exists public.i360_fotos (
  id               uuid        primary key,
  project_id       text        not null,
  captura_id       uuid        not null,
  tipo             text        not null default '360' check (tipo in ('360', 'convencional')),
  nombre_archivo   text        not null check (char_length(nombre_archivo) between 5 and 200),
  nombre_original  text        not null default '' check (char_length(nombre_original) <= 255),
  tamano           bigint      not null check (tamano > 0 and tamano <= 62914560),
  ancho            integer     check (ancho > 0),
  alto             integer     check (alto > 0),
  miniatura        text        not null default '' check (char_length(miniatura) <= 300000),
  ruta_temporal    text,
  cde_carpeta_id   text,
  cde_file_id      text,
  cde_version_id   text,
  estado           text        not null default 'subiendo' check (estado in ('subiendo', 'en_cde', 'error')),
  error            text        not null default '' check (char_length(error) <= 2000),
  creado           timestamptz not null default now(),
  actualizado      timestamptz not null default now(),
  unique (project_id, id),
  foreign key (project_id, captura_id) references public.i360_capturas (project_id, id),
  check (estado <> 'en_cde' or (cde_file_id is not null and cde_version_id is not null))
);
create index if not exists i360_fotos_captura on public.i360_fotos (project_id, captura_id);

-- ---------------------------------------------------------------- seguridad: solo el servidor

alter table public.i360_migraciones enable row level security;
alter table public.i360_config enable row level security;
alter table public.i360_puntos enable row level security;
alter table public.i360_capturas enable row level security;
alter table public.i360_fotos enable row level security;

revoke all on public.i360_migraciones, public.i360_config, public.i360_puntos, public.i360_capturas, public.i360_fotos from anon, authenticated;
-- Sin "delete" (nada se borra).
grant select, insert, update on public.i360_migraciones, public.i360_config, public.i360_puntos, public.i360_capturas, public.i360_fotos to service_role;

-- Bucket privado para la copia temporal de las fotos mientras se suben al CDE. Solo existe en
-- Supabase: el navegador sube con un enlace firmado de un solo objeto y el servidor la borra
-- cuando la foto ya está en el CDE.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('i360-fotos', 'i360-fotos', false) on conflict (id) do nothing;
    begin
      update storage.buckets
         set public = false, file_size_limit = 62914560, allowed_mime_types = array['image/jpeg']
       where id = 'i360-fotos';
    exception when undefined_column then
      null; -- older Storage without per-bucket limits: the server checks them anyway
    end;
  end if;
end;
$$;

insert into public.i360_migraciones (bloque, descripcion)
values (1, 'Puntos de captura en el modelo y fotos 360 por fecha (tablas propias por proyecto)')
on conflict (bloque) do nothing;

-- ================================================================ bloque 2: alineación de fotos
-- La cámara no siempre queda mirando hacia el mismo lado en cada visita. En «Comparar fechas» un
-- editor gira cada foto hasta que coincida con las otras fechas del mismo punto y la guarda: el
-- giro queda aquí para que cualquier persona del proyecto vea las fotos ya alineadas.
-- giro_grados: de -180 (sin incluir) a 180, en décimas de grado; 0 = como salió de la cámara.

alter table public.i360_capturas add column if not exists giro_grados numeric(4,1) not null default 0;
alter table public.i360_capturas add column if not exists giro_por    text;
alter table public.i360_capturas add column if not exists giro_en     timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'i360_capturas_giro_rango' and conrelid = 'public.i360_capturas'::regclass) then
    alter table public.i360_capturas add constraint i360_capturas_giro_rango check (giro_grados > -180 and giro_grados <= 180);
  end if;
end;
$$;

insert into public.i360_migraciones (bloque, descripcion)
values (2, 'Giro de alineación de cada foto 360 (comparar fechas), visible para todo el proyecto')
on conflict (bloque) do nothing;

-- ================================================================ bloque 3: elementos del modelo por punto
-- Qué elementos del modelo BIM ve cada punto, ligados por su IFCGUID (decisión del dueño del
-- 30-11-2026). El panel del visor los asocia solo al crear el punto (lo que se ve desde el trípode,
-- del mismo piso y a 8 m o menos; si dos puntos ven el mismo elemento, queda en el más cercano) y
-- una persona los agrega o quita a mano.
-- Un elemento (modelo + GUID) está activo en UN SOLO punto del proyecto: lo garantiza el índice
-- único parcial. Quitar no borra: llena quitado_en, quién y por qué, y la fila queda de historial.
-- Lo que alguien quitó a mano de un punto (quitado_a_mano) no vuelve a entrar con la asociación
-- automática de ese punto. model_id es el archivo del modelo en Trimble Connect (el mismo en todas
-- sus versiones); ifc_guid, el GUID IFC de 22 caracteres. distancia_m: del trípode al elemento.

create table if not exists public.i360_punto_elementos (
  id                 uuid          primary key,
  project_id         text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  punto_id           uuid          not null,
  model_id           text          not null check (char_length(model_id) between 1 and 64),
  ifc_guid           text          not null check (ifc_guid ~ '^[0-3][0-9A-Za-z_$]{21}$'),
  clase              text          not null default '' check (char_length(clase) <= 80),
  nombre             text          not null default '' check (char_length(nombre) <= 200),
  distancia_m        numeric(7,2)  check (distancia_m >= 0),
  fuente             text          not null check (fuente in ('auto', 'manual')),
  creado             timestamptz   not null default now(),
  creado_por         text          not null,
  creado_por_nombre  text          not null default '',
  quitado_en         timestamptz,
  quitado_por        text,
  quitado_motivo     text          not null default '' check (char_length(quitado_motivo) <= 300),
  quitado_a_mano     boolean       not null default false,
  foreign key (project_id, punto_id) references public.i360_puntos (project_id, id),
  check ((quitado_en is null) = (quitado_por is null))
);
create unique index if not exists i360_punto_elementos_unico on public.i360_punto_elementos (project_id, model_id, ifc_guid) where quitado_en is null;
create index if not exists i360_punto_elementos_punto on public.i360_punto_elementos (project_id, punto_id);
create index if not exists i360_punto_elementos_guid on public.i360_punto_elementos (project_id, ifc_guid);

alter table public.i360_punto_elementos enable row level security;
revoke all on public.i360_punto_elementos from anon, authenticated;
-- Sin "delete" (nada se borra).
grant select, insert, update on public.i360_punto_elementos to service_role;

-- Agrega y quita elementos de un punto en un solo paso (o todo o nada).
--   p_agregar: [{modelId, guid, clase, nombre, distancia, fuente}]
--   p_quitar:  [{modelId, guid}] (se marcan quitados con p_motivo; p_a_mano dice si fue una persona)
--   p_mover:   [{modelId, guid}] que la persona confirmó pasar desde otro punto.
-- Un elemento que ya está activo en otro punto y no viene en p_mover no se toca: vuelve en
-- "conflictos" con el punto donde está. Devuelve {agregados, movidos, quitados, conflictos}.
create or replace function public.i360_asociar_elementos(
  p_project_id text, p_punto_id uuid, p_agregar jsonb, p_quitar jsonb, p_mover jsonb,
  p_motivo text, p_a_mano boolean, p_quien text, p_quien_nombre text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_codigo text;
  v_estado text;
  e jsonb;
  v_otro record;
  v_agregados integer := 0;
  v_movidos integer := 0;
  v_quitados integer := 0;
  v_conflictos jsonb := '[]'::jsonb;
  v_quien text := coalesce(nullif(btrim(p_quien_nombre), ''), p_quien);
begin
  select codigo, estado into v_codigo, v_estado
    from public.i360_puntos where project_id = p_project_id and id = p_punto_id;
  if not found then
    raise exception 'i360:no-existe';
  end if;
  if v_estado <> 'activo' and jsonb_array_length(coalesce(p_agregar, '[]'::jsonb)) > 0 then
    raise exception 'i360:punto-inactivo';
  end if;
  -- One change at a time per project: two people moving the same element never cross.
  perform pg_advisory_xact_lock(hashtext('i360-elementos:' || p_project_id));

  for e in select * from jsonb_array_elements(coalesce(p_quitar, '[]'::jsonb)) loop
    update public.i360_punto_elementos
       set quitado_en = now(), quitado_por = v_quien, quitado_motivo = left(coalesce(p_motivo, ''), 300), quitado_a_mano = coalesce(p_a_mano, false)
     where project_id = p_project_id and punto_id = p_punto_id
       and model_id = e ->> 'modelId' and ifc_guid = e ->> 'guid' and quitado_en is null;
    if found then
      v_quitados := v_quitados + 1;
    end if;
  end loop;

  for e in select * from jsonb_array_elements(coalesce(p_agregar, '[]'::jsonb)) loop
    select pe.id, pe.punto_id, pe.fuente, p.codigo into v_otro
      from public.i360_punto_elementos pe
      join public.i360_puntos p on p.project_id = pe.project_id and p.id = pe.punto_id
     where pe.project_id = p_project_id and pe.model_id = e ->> 'modelId' and pe.ifc_guid = e ->> 'guid' and pe.quitado_en is null;
    if found then
      if v_otro.punto_id = p_punto_id then
        continue;
      end if;
      if not (coalesce(p_mover, '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('modelId', e ->> 'modelId', 'guid', e ->> 'guid'))) then
        v_conflictos := v_conflictos || jsonb_build_array(jsonb_build_object(
          'modelId', e ->> 'modelId', 'guid', e ->> 'guid', 'puntoId', v_otro.punto_id, 'codigo', v_otro.codigo, 'fuente', v_otro.fuente));
        continue;
      end if;
      update public.i360_punto_elementos
         set quitado_en = now(), quitado_por = v_quien, quitado_motivo = left('Pasado a ' || v_codigo, 300), quitado_a_mano = false
       where id = v_otro.id;
      v_movidos := v_movidos + 1;
    else
      v_agregados := v_agregados + 1;
    end if;
    insert into public.i360_punto_elementos (id, project_id, punto_id, model_id, ifc_guid, clase, nombre, distancia_m, fuente, creado_por, creado_por_nombre)
    values (gen_random_uuid(), p_project_id, p_punto_id, e ->> 'modelId', e ->> 'guid', left(coalesce(e ->> 'clase', ''), 80),
            left(coalesce(e ->> 'nombre', ''), 200), (e ->> 'distancia')::numeric(7,2), e ->> 'fuente', p_quien, coalesce(p_quien_nombre, ''));
  end loop;

  return jsonb_build_object('agregados', v_agregados, 'movidos', v_movidos, 'quitados', v_quitados, 'conflictos', v_conflictos);
end;
$$;

revoke all on function public.i360_asociar_elementos(text, uuid, jsonb, jsonb, jsonb, text, boolean, text, text) from public, anon, authenticated;
grant execute on function public.i360_asociar_elementos(text, uuid, jsonb, jsonb, jsonb, text, boolean, text, text) to service_role;

insert into public.i360_migraciones (bloque, descripcion)
values (3, 'Elementos del modelo (IFCGUID) que ve cada punto 360: un elemento en un solo punto, automático y editable')
on conflict (bloque) do nothing;

-- ================================================================ bloque 4: análisis con IA de las fotos
-- Fase B del plan de IA (aprobada por el dueño el 30-11-2026): la IA mira las 8 vistas marcadas de
-- una foto (los elementos del punto numerados) y propone el estado de cada elemento; reglas fijas
-- (lib/inspeccion-360/estados.ts) bajan la propuesta cuando la evidencia no alcanza; una persona
-- acepta o corrige cada estado. La IA nunca valida nada sola.
-- Estados: no_iniciado, en_ejecucion, ejecutado_visualmente (los elige la IA) y pendiente_revision,
-- posible_nc, no_verificable (los ponen las reglas).
-- Las 8 vistas que vio la IA quedan en el bucket privado i360-fotos (ia/<proyecto>/<análisis>/),
-- para revisar después qué vio. Nada se borra.

create table if not exists public.i360_analisis (
  id                      uuid          primary key,
  project_id              text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  punto_id                uuid          not null,
  captura_id              uuid          not null,
  modelo                  text          not null default '' check (char_length(modelo) <= 80),
  version_instrucciones   text          not null default '' check (char_length(version_instrucciones) <= 40),
  estado                  text          not null check (estado in ('ok', 'error', 'rechazado')),
  detalle                 text          not null default '' check (char_length(detalle) <= 2000),
  elementos               integer       not null default 0 check (elementos >= 0),
  vistas                  integer       not null default 0 check (vistas between 0 and 8),
  tokens_entrada          integer       not null default 0,
  tokens_salida           integer       not null default 0,
  tokens_cache_escritura  integer       not null default 0,
  tokens_cache_lectura    integer       not null default 0,
  costo_usd               numeric(12,6) not null default 0 check (costo_usd >= 0),
  trm                     numeric(10,2) not null default 0,
  costo_cop               numeric(12,2) not null default 0 check (costo_cop >= 0),
  respuesta               jsonb,
  creado                  timestamptz   not null default now(),
  creado_por              text          not null,
  creado_por_nombre       text          not null default '',
  foreign key (project_id, punto_id) references public.i360_puntos (project_id, id),
  foreign key (project_id, captura_id) references public.i360_capturas (project_id, id),
  unique (project_id, id)
);
create index if not exists i360_analisis_mes on public.i360_analisis (project_id, creado);
create index if not exists i360_analisis_captura on public.i360_analisis (project_id, captura_id, creado desc);

-- Una fila por elemento analizado: lo que dijo la IA, lo que propusieron las reglas y lo que
-- decidió la persona (decision / estado_final; se llena una sola vez).
create table if not exists public.i360_resultados_ia (
  id                   uuid          primary key,
  project_id           text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  analisis_id          uuid          not null,
  captura_id           uuid          not null,
  punto_id             uuid          not null,
  model_id             text          not null check (char_length(model_id) between 1 and 64),
  ifc_guid             text          not null check (ifc_guid ~ '^[0-3][0-9A-Za-z_$]{21}$'),
  numero               integer       not null check (numero between 1 and 9999),
  clase                text          not null default '' check (char_length(clase) <= 80),
  nombre               text          not null default '' check (char_length(nombre) <= 200),
  estado_ia            text          check (estado_ia in ('no_iniciado', 'en_ejecucion', 'ejecutado_visualmente', 'no_identificable')),
  estado_propuesto     text          not null check (estado_propuesto in ('no_iniciado', 'en_ejecucion', 'ejecutado_visualmente', 'pendiente_revision', 'posible_nc', 'no_verificable')),
  regla                text          not null default '' check (char_length(regla) <= 20),
  motivo               text          not null default '' check (char_length(motivo) <= 500),
  confianza            numeric(4,3)  check (confianza between 0 and 1),
  visibilidad          text          not null default '' check (char_length(visibilidad) <= 20),
  fraccion_visible     numeric(4,3)  check (fraccion_visible between 0 and 1),
  vista                integer       check (vista between 1 and 8),
  evidencia            text          not null default '' check (char_length(evidencia) <= 1000),
  defecto              text          not null default '' check (char_length(defecto) <= 500),
  decision             text          check (decision in ('aceptado', 'corregido')),
  estado_final         text          check (estado_final in ('no_iniciado', 'en_ejecucion', 'ejecutado_visualmente', 'pendiente_revision', 'posible_nc', 'no_verificable')),
  decidido_por         text,
  decidido_por_nombre  text          not null default '',
  decidido_en          timestamptz,
  nota                 text          not null default '' check (char_length(nota) <= 1000),
  foreign key (project_id, analisis_id) references public.i360_analisis (project_id, id),
  check ((decision is null) = (estado_final is null)),
  check ((decision is null) = (decidido_en is null)),
  unique (project_id, id)
);
create index if not exists i360_resultados_analisis on public.i360_resultados_ia (project_id, analisis_id);
create index if not exists i360_resultados_elemento on public.i360_resultados_ia (project_id, model_id, ifc_guid);

-- Estados validados por una persona: una fila por cada validación (historial); el vigente de cada
-- elemento es el último (vista i360_estados_vigentes).
create table if not exists public.i360_estados (
  id                   uuid          primary key,
  project_id           text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  model_id             text          not null check (char_length(model_id) between 1 and 64),
  ifc_guid             text          not null check (ifc_guid ~ '^[0-3][0-9A-Za-z_$]{21}$'),
  estado               text          not null check (estado in ('no_iniciado', 'en_ejecucion', 'ejecutado_visualmente', 'pendiente_revision', 'posible_nc', 'no_verificable')),
  punto_id             uuid,
  captura_id           uuid,
  resultado_id         uuid,
  fuente               text          not null check (fuente in ('ia_aceptada', 'ia_corregida', 'manual')),
  nota                 text          not null default '' check (char_length(nota) <= 1000),
  validado_por         text          not null,
  validado_por_nombre  text          not null default '',
  validado_en          timestamptz   not null default now(),
  foreign key (project_id, resultado_id) references public.i360_resultados_ia (project_id, id)
);
create index if not exists i360_estados_elemento on public.i360_estados (project_id, model_id, ifc_guid, validado_en desc);

create or replace view public.i360_estados_vigentes with (security_invoker = true) as
  select distinct on (project_id, model_id, ifc_guid) *
    from public.i360_estados
   order by project_id, model_id, ifc_guid, validado_en desc, id desc;

alter table public.i360_analisis enable row level security;
alter table public.i360_resultados_ia enable row level security;
alter table public.i360_estados enable row level security;
revoke all on public.i360_analisis, public.i360_resultados_ia, public.i360_estados, public.i360_estados_vigentes from anon, authenticated;
-- Sin "delete" (nada se borra).
grant select, insert, update on public.i360_analisis, public.i360_resultados_ia, public.i360_estados to service_role;
grant select on public.i360_estados_vigentes to service_role;

-- Decide resultados de la IA en un solo paso: cada decisión marca el resultado (una sola vez) y
-- agrega el estado validado del elemento. p_decisiones: [{id, estado, nota}]. Un resultado ya
-- decidido (por otra persona) se omite. Devuelve {validados, omitidos}.
create or replace function public.i360_validar_resultados(p_project_id text, p_decisiones jsonb, p_quien text, p_quien_nombre text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d jsonb;
  r public.i360_resultados_ia%rowtype;
  v_validados integer := 0;
  v_omitidos integer := 0;
  v_decision text;
begin
  for d in select * from jsonb_array_elements(coalesce(p_decisiones, '[]'::jsonb)) loop
    select * into r from public.i360_resultados_ia
     where project_id = p_project_id and id = (d ->> 'id')::uuid
     for update;
    if not found or r.decision is not null then
      v_omitidos := v_omitidos + 1;
      continue;
    end if;
    v_decision := case when d ->> 'estado' = r.estado_propuesto then 'aceptado' else 'corregido' end;
    update public.i360_resultados_ia
       set decision = v_decision, estado_final = d ->> 'estado', decidido_por = p_quien,
           decidido_por_nombre = coalesce(p_quien_nombre, ''), decidido_en = now(), nota = left(coalesce(d ->> 'nota', ''), 1000)
     where id = r.id;
    insert into public.i360_estados (id, project_id, model_id, ifc_guid, estado, punto_id, captura_id, resultado_id, fuente, nota, validado_por, validado_por_nombre)
    values (gen_random_uuid(), p_project_id, r.model_id, r.ifc_guid, d ->> 'estado', r.punto_id, r.captura_id, r.id,
            case when v_decision = 'aceptado' then 'ia_aceptada' else 'ia_corregida' end, left(coalesce(d ->> 'nota', ''), 1000), p_quien, coalesce(p_quien_nombre, ''));
    v_validados := v_validados + 1;
  end loop;
  return jsonb_build_object('validados', v_validados, 'omitidos', v_omitidos);
end;
$$;

revoke all on function public.i360_validar_resultados(text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.i360_validar_resultados(text, jsonb, text, text) to service_role;

insert into public.i360_migraciones (bloque, descripcion)
values (4, 'Análisis con IA de las fotos 360: propuesta de estado por elemento, revisión de una persona y estados validados')
on conflict (bloque) do nothing;

-- ================================================================ bloque 5: comparación con la foto anterior
-- Fase C del plan de IA (aprobada por el dueño el 30-11-2026): al analizar una foto, la IA recibe
-- también las 8 vistas de la foto anterior del mismo punto (mismas direcciones y mismos números) y
-- dice, por elemento, si la obra avanzó, siguió igual, retrocedió o no se puede comparar. Un
-- retroceso visible pasa a posible no conformidad (regla R10). Las vistas de la foto anterior
-- quedan en el bucket junto a las otras (ia/<proyecto>/<análisis>/anterior-n.jpg).

alter table public.i360_analisis add column if not exists captura_anterior_id uuid;
alter table public.i360_analisis add column if not exists vistas_anteriores   integer not null default 0;
alter table public.i360_resultados_ia add column if not exists cambio text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'i360_analisis_vistas_anteriores' and conrelid = 'public.i360_analisis'::regclass) then
    alter table public.i360_analisis add constraint i360_analisis_vistas_anteriores check (vistas_anteriores between 0 and 8);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'i360_analisis_captura_anterior' and conrelid = 'public.i360_analisis'::regclass) then
    alter table public.i360_analisis add constraint i360_analisis_captura_anterior
      foreign key (project_id, captura_anterior_id) references public.i360_capturas (project_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'i360_resultados_cambio' and conrelid = 'public.i360_resultados_ia'::regclass) then
    alter table public.i360_resultados_ia add constraint i360_resultados_cambio
      check (cambio is null or cambio in ('avanzo', 'igual', 'retrocedio', 'no_comparable'));
  end if;
end;
$$;

insert into public.i360_migraciones (bloque, descripcion)
values (5, 'Comparación con la foto anterior del punto en el análisis con IA (avanzó, igual, retrocedió) e historial por elemento')
on conflict (bloque) do nothing;

-- ================================================================ bloque 6: plano de fondo del mapa de cada piso
-- Mapa del visor de fotos (aprobado por el dueño el 01-12-2026): cada torre y piso puede tener un
-- plano de fondo, tomado del visor 3D en vista de planta o cargado como PDF o imagen, con su
-- calibración (escala, giro y posición) para que los puntos y el radar caigan sobre el dibujo.
-- La imagen (JPEG) queda en el bucket i360-fotos (planos/<proyecto>/<plano>.jpg). Un plano nunca se
-- borra: al poner otro, el anterior queda inactivo con su motivo.

create table if not exists public.i360_planos (
  id                 uuid          primary key,
  project_id         text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  torre              text          not null check (torre ~ '^[A-Z0-9]{2,6}$'),
  piso               text          not null check (piso ~ '^[A-Z0-9]{2,6}$'),
  origen             text          not null check (origen in ('visor', 'archivo')),
  nombre_original    text          not null default '' check (char_length(nombre_original) <= 200),
  ruta               text          not null check (char_length(ruta) between 1 and 300),
  ancho              integer       not null check (ancho between 1 and 20000),
  alto               integer       not null check (alto between 1 and 20000),
  tamano             integer       not null check (tamano between 1 and 10485760),
  -- Del modelo (x, y en metros) a la imagen (píxeles): {"a": [re, im], "b": [re, im]}; null sin calibrar.
  calibracion        jsonb,
  activo             boolean       not null default true,
  motivo             text          not null default '' check (char_length(motivo) <= 300),
  version            integer       not null default 1,
  creado             timestamptz   not null default now(),
  creado_por         text          not null,
  creado_por_nombre  text          not null default '',
  actualizado        timestamptz   not null default now(),
  actualizado_por    text
);
create unique index if not exists i360_planos_activo on public.i360_planos (project_id, torre, piso) where activo;
create index if not exists i360_planos_proyecto on public.i360_planos (project_id, torre, piso, creado desc);

alter table public.i360_planos enable row level security;
revoke all on public.i360_planos from anon, authenticated;
-- Sin "delete" (nada se borra).
grant select, insert, update on public.i360_planos to service_role;

insert into public.i360_migraciones (bloque, descripcion)
values (6, 'Plano de fondo calibrado del mapa de cada torre y piso (vista de planta del visor 3D o PDF / imagen)')
on conflict (bloque) do nothing;

-- ================================================================ bloque 7: acciones marcadas sobre las fotos
-- Fase 1 de las acciones (aprobada por el dueño el 03-12-2026): una persona marca un sitio de una foto
-- 360 (yaw y pitch del visor, con el giro de alineación ya aplicado, así el pin cae en el mismo sitio
-- en todas las fechas del punto) y llena título, descripción, tipo, vencimiento, destinatario, oficio,
-- prioridad y estado. Nada se borra: una acción equivocada se anula con motivo.

create table if not exists public.i360_acciones (
  id                      uuid              primary key,
  project_id              text              not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  punto_id                uuid              not null,
  captura_id              uuid              not null,
  yaw                     double precision  not null check (yaw > -3.1416 and yaw <= 3.1416),
  pitch                   double precision  not null check (pitch between -1.5709 and 1.5709),
  titulo                  text              not null check (char_length(titulo) between 1 and 200),
  descripcion             text              not null default '' check (char_length(descripcion) <= 2000),
  tipo                    text              not null check (tipo in ('observacion', 'no_conformidad', 'pendiente', 'seguridad', 'calidad')),
  vence                   date,
  destinatario_id         text              check (destinatario_id is null or char_length(destinatario_id) between 1 and 100),
  destinatario_nombre     text              not null default '' check (char_length(destinatario_nombre) <= 200),
  oficio                  text              not null check (oficio in ('mamposteria', 'panete', 'estuco_pintura', 'enchapes', 'electrico', 'hidrosanitario', 'carpinteria', 'estructura', 'otro')),
  prioridad               text              not null check (prioridad in ('baja', 'media', 'alta', 'critica')),
  estado                  text              not null check (estado in ('abierta', 'en_proceso', 'cerrada')),
  anulada                 boolean           not null default false,
  motivo                  text              not null default '' check (char_length(motivo) <= 300),
  version                 integer           not null default 1,
  creado                  timestamptz       not null default now(),
  creado_por              text              not null,
  creado_por_nombre       text              not null default '',
  actualizado             timestamptz       not null default now(),
  actualizado_por         text,
  actualizado_por_nombre  text              not null default '',
  foreign key (project_id, punto_id) references public.i360_puntos (project_id, id),
  foreign key (project_id, captura_id) references public.i360_capturas (project_id, id)
);
create index if not exists i360_acciones_punto on public.i360_acciones (project_id, punto_id, creado);

alter table public.i360_acciones enable row level security;
revoke all on public.i360_acciones from anon, authenticated;
-- Sin "delete" (nada se borra).
grant select, insert, update on public.i360_acciones to service_role;

insert into public.i360_migraciones (bloque, descripcion)
values (7, 'Acciones marcadas sobre las fotos 360 (título, tipo, vencimiento, destinatario, oficio, prioridad y estado)')
on conflict (bloque) do nothing;

-- =====================================================================================================
-- Bloque 8 · Sitio de cada acción en el mapa del piso (03-12-2026)
-- La persona arrastra el pin de la acción en el mapa del radar hasta donde está en el espacio; el visor
-- 3D lo pone ahí. x, y en metros del modelo; sin valor, el sitio se calcula desde la foto.
-- Se puede ejecutar varias veces.
-- =====================================================================================================
alter table public.i360_acciones add column if not exists planta_x double precision;
alter table public.i360_acciones add column if not exists planta_y double precision;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'i360_acciones_planta') then
    alter table public.i360_acciones add constraint i360_acciones_planta
      check ((planta_x is null) = (planta_y is null) and (planta_x is null or (abs(planta_x) < 1e7 and abs(planta_y) < 1e7)));
  end if;
end $$;

insert into public.i360_migraciones (bloque, descripcion)
values (8, 'Sitio de cada acción en el mapa del piso (planta_x, planta_y)')
on conflict (bloque) do nothing;

-- =====================================================================================================
-- Bloque 9 · Editar pisos (03-12-2026)
-- Al cambiar el nombre de un piso (torre y piso), sus puntos cambian de código; el código anterior queda
-- aquí, en orden. Se puede ejecutar varias veces.
-- =====================================================================================================
alter table public.i360_puntos add column if not exists codigos_anteriores jsonb not null default '[]'::jsonb;

insert into public.i360_migraciones (bloque, descripcion)
values (9, 'Editar pisos: códigos anteriores de cada punto (codigos_anteriores)')
on conflict (bloque) do nothing;

-- =====================================================================================================
-- Bloque 10 · Elemento de referencia de cada piso (04-12-2026)
-- La persona elige en el visor 3D un elemento del piso (su losa, una columna…); su caja dice dónde está
-- el piso (nivel y contorno), así «Aislar piso» funciona aunque el piso no tenga puntos. Nada se borra:
-- al elegir otro elemento, el anterior queda inactivo con su motivo. Se puede ejecutar varias veces.
-- =====================================================================================================
create table if not exists public.i360_pisos (
  id                 uuid          primary key,
  project_id         text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  torre              text          not null check (torre ~ '^[A-Z0-9]{2,6}$'),
  piso               text          not null check (piso ~ '^[A-Z0-9]{2,6}$'),
  -- [{"modelId": "...", "guid": "..."}] (1 a 50 elementos)
  refs               jsonb         not null check (jsonb_typeof(refs) = 'array' and jsonb_array_length(refs) between 1 and 50),
  nombre             text          not null default '' check (char_length(nombre) <= 300),
  -- {"min": [x, y, z], "max": [x, y, z]} en metros del modelo
  caja               jsonb         not null check (jsonb_typeof(caja) = 'object'),
  activo             boolean       not null default true,
  motivo             text          not null default '' check (char_length(motivo) <= 300),
  version            integer       not null default 1,
  creado             timestamptz   not null default now(),
  creado_por         text          not null,
  actualizado        timestamptz   not null default now(),
  actualizado_por    text
);
create unique index if not exists i360_pisos_activo on public.i360_pisos (project_id, torre, piso) where activo;

alter table public.i360_pisos enable row level security;
revoke all on public.i360_pisos from anon, authenticated;
-- Sin "delete" (nada se borra).
grant select, insert, update on public.i360_pisos to service_role;

insert into public.i360_migraciones (bloque, descripcion)
values (10, 'Elemento de referencia de cada piso en el modelo 3D (para aislar el piso)')
on conflict (bloque) do nothing;

-- =====================================================================================================
-- Bloque 11 · Unidades constructivas (04-12-2026)
-- Cada código de torre de los pisos (TR1, TR4…) pertenece a una unidad con tipo y nombre («Torre 1»,
-- «Tramo 1»); el panel agrupa los pisos por ellas. Nada se borra: al cambiar una unidad, la anterior
-- queda inactiva con su motivo. Se puede ejecutar varias veces.
-- =====================================================================================================
create table if not exists public.i360_unidades (
  id                 uuid          primary key,
  project_id         text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  torre              text          not null check (torre ~ '^[A-Z0-9]{2,6}$'),
  tipo               text          not null check (tipo in ('torre', 'tramo', 'bloque', 'sotano', 'otro')),
  nombre             text          not null check (char_length(nombre) between 1 and 40),
  orden              integer       not null default 0 check (orden between 0 and 999),
  activo             boolean       not null default true,
  motivo             text          not null default '' check (char_length(motivo) <= 300),
  version            integer       not null default 1,
  creado             timestamptz   not null default now(),
  creado_por         text          not null,
  actualizado        timestamptz   not null default now(),
  actualizado_por    text
);
create unique index if not exists i360_unidades_activa on public.i360_unidades (project_id, torre) where activo;
create unique index if not exists i360_unidades_nombre on public.i360_unidades (project_id, lower(nombre)) where activo;

alter table public.i360_unidades enable row level security;
revoke all on public.i360_unidades from anon, authenticated;
-- Sin "delete" (nada se borra).
grant select, insert, update on public.i360_unidades to service_role;

insert into public.i360_migraciones (bloque, descripcion)
values (11, 'Unidades constructivas: tipo y nombre de cada código de torre (agrupar los pisos)')
on conflict (bloque) do nothing;

-- =====================================================================================================
-- Bloque 12 · Unidades constructivas por encima de las torres (07-12-2026)
-- Corrige el bloque 11. La unidad constructiva es una fase, etapa, tramo o sector del proyecto y está por
-- encima de la torre: proyecto › unidad constructiva › torre › piso › punto. Una unidad agrupa una o
-- varias torres; cada torre pertenece a una sola unidad (o a ninguna).
--   i360_unidades_obra: cada unidad (tipo, nombre, orden); «clave» la identifica en todas sus versiones.
--   i360_torres: cada código de torre de los pisos (TR1, TR4…) con su nombre («Torre 4») y la clave de
--   su unidad (vacía: sin unidad).
-- La tabla i360_unidades del bloque 11 queda sin uso (no se borra). Nada se borra: al cambiar una unidad
-- o una torre, la fila anterior queda inactiva con su motivo. Se puede ejecutar varias veces.
-- =====================================================================================================
create table if not exists public.i360_unidades_obra (
  id                 uuid          primary key,
  project_id         text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  clave              uuid          not null,
  tipo               text          not null check (tipo in ('fase', 'etapa', 'tramo', 'sector', 'otro')),
  nombre             text          not null check (char_length(nombre) between 1 and 40),
  orden              integer       not null default 0 check (orden between 0 and 999),
  activo             boolean       not null default true,
  motivo             text          not null default '' check (char_length(motivo) <= 300),
  version            integer       not null default 1,
  creado             timestamptz   not null default now(),
  creado_por         text          not null,
  actualizado        timestamptz   not null default now(),
  actualizado_por    text
);
create unique index if not exists i360_unidades_obra_activa on public.i360_unidades_obra (project_id, clave) where activo;
create unique index if not exists i360_unidades_obra_nombre on public.i360_unidades_obra (project_id, lower(nombre)) where activo;

create table if not exists public.i360_torres (
  id                 uuid          primary key,
  project_id         text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  torre              text          not null check (torre ~ '^[A-Z0-9]{2,6}$'),
  nombre             text          not null check (char_length(nombre) between 1 and 40),
  unidad             uuid,
  activo             boolean       not null default true,
  motivo             text          not null default '' check (char_length(motivo) <= 300),
  version            integer       not null default 1,
  creado             timestamptz   not null default now(),
  creado_por         text          not null,
  actualizado        timestamptz   not null default now(),
  actualizado_por    text
);
create unique index if not exists i360_torres_activa on public.i360_torres (project_id, torre) where activo;

alter table public.i360_unidades_obra enable row level security;
alter table public.i360_torres enable row level security;
revoke all on public.i360_unidades_obra from anon, authenticated;
revoke all on public.i360_torres from anon, authenticated;
-- Sin "delete" (nada se borra).
grant select, insert, update on public.i360_unidades_obra to service_role;
grant select, insert, update on public.i360_torres to service_role;

insert into public.i360_migraciones (bloque, descripcion)
values (12, 'Unidades constructivas (fase, etapa, tramo, sector) por encima de las torres, y el nombre de cada torre')
on conflict (bloque) do nothing;

-- =====================================================================================================
-- Bloque 13 · Siglas de las unidades constructivas y de las torres (07-12-2026)
-- Cada unidad (ET1) y cada torre (T3) puede llevar una sigla escrita a mano: mayúsculas, números o
-- guiones, hasta 10. Dos unidades vigentes no comparten sigla. Se puede ejecutar varias veces.
-- Cambio del 07-12-2026 (decisión del dueño): la sigla de la torre es su código (TR2), que ahora se puede
-- editar (sus puntos, planos y pisos pasan al código nuevo). La columna sigla de i360_torres ya no se usa;
-- se deja como está (no se borra nada).
-- =====================================================================================================
alter table public.i360_unidades_obra add column if not exists sigla text not null default '' check (sigla ~ '^[A-Z0-9-]{0,10}$');
alter table public.i360_torres add column if not exists sigla text not null default '' check (sigla ~ '^[A-Z0-9-]{0,10}$');
create unique index if not exists i360_unidades_obra_sigla on public.i360_unidades_obra (project_id, sigla) where activo and sigla <> '';

insert into public.i360_migraciones (bloque, descripcion)
values (13, 'Siglas de las unidades constructivas y de las torres')
on conflict (bloque) do nothing;

-- =====================================================================================================
-- Bloque 14 · % de ejecución de cada elemento (09-12-2026, fase 2 pedida por el dueño)
-- Cada estado validado guarda también el % ejecutado: No iniciado = 0 %, Ejecutado visualmente = 100 %,
-- En ejecución = de 1 a 99 % (lo escribe la persona; vacío = sin medir). Los demás estados no llevan %.
-- La persona lo pone al aceptar o corregir la propuesta de la IA, o lo cambia a mano desde el historial
-- del elemento (fuente 'manual', con nota). Las filas anteriores quedan sin % (se leen 0 / 100 / sin
-- medir según su estado). Se puede ejecutar varias veces. Nada se borra.
-- =====================================================================================================
alter table public.i360_estados add column if not exists porcentaje smallint;
alter table public.i360_resultados_ia add column if not exists porcentaje_final smallint;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'i360_estados_porcentaje' and conrelid = 'public.i360_estados'::regclass) then
    alter table public.i360_estados add constraint i360_estados_porcentaje check (
      porcentaje is null
      or (estado = 'no_iniciado' and porcentaje = 0)
      or (estado = 'en_ejecucion' and porcentaje between 1 and 99)
      or (estado = 'ejecutado_visualmente' and porcentaje = 100));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'i360_resultados_porcentaje' and conrelid = 'public.i360_resultados_ia'::regclass) then
    alter table public.i360_resultados_ia add constraint i360_resultados_porcentaje check (porcentaje_final is null or porcentaje_final between 0 and 100);
  end if;
end;
$$;

-- The view lists every column of i360_estados: made again so it also has the new one.
create or replace view public.i360_estados_vigentes with (security_invoker = true) as
  select distinct on (project_id, model_id, ifc_guid) *
    from public.i360_estados
   order by project_id, model_id, ifc_guid, validado_en desc, id desc;
grant select on public.i360_estados_vigentes to service_role;

-- Same as in bloque 4, now with the % of each decision (p_decisiones: [{id, estado, porcentaje, nota}]).
-- No iniciado and Ejecutado visualmente always keep 0 and 100. It answers "porcentaje": true so the server
-- knows this version is the one in force.
create or replace function public.i360_validar_resultados(p_project_id text, p_decisiones jsonb, p_quien text, p_quien_nombre text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d jsonb;
  r public.i360_resultados_ia%rowtype;
  v_validados integer := 0;
  v_omitidos integer := 0;
  v_decision text;
  v_estado text;
  v_pct smallint;
begin
  for d in select * from jsonb_array_elements(coalesce(p_decisiones, '[]'::jsonb)) loop
    select * into r from public.i360_resultados_ia
     where project_id = p_project_id and id = (d ->> 'id')::uuid
     for update;
    if not found or r.decision is not null then
      v_omitidos := v_omitidos + 1;
      continue;
    end if;
    v_estado := d ->> 'estado';
    v_pct := case v_estado
               when 'no_iniciado' then 0
               when 'ejecutado_visualmente' then 100
               when 'en_ejecucion' then nullif(d ->> 'porcentaje', '')::smallint
               else null
             end;
    v_decision := case when v_estado = r.estado_propuesto then 'aceptado' else 'corregido' end;
    update public.i360_resultados_ia
       set decision = v_decision, estado_final = v_estado, porcentaje_final = v_pct, decidido_por = p_quien,
           decidido_por_nombre = coalesce(p_quien_nombre, ''), decidido_en = now(), nota = left(coalesce(d ->> 'nota', ''), 1000)
     where id = r.id;
    insert into public.i360_estados (id, project_id, model_id, ifc_guid, estado, porcentaje, punto_id, captura_id, resultado_id, fuente, nota, validado_por, validado_por_nombre)
    values (gen_random_uuid(), p_project_id, r.model_id, r.ifc_guid, v_estado, v_pct, r.punto_id, r.captura_id, r.id,
            case when v_decision = 'aceptado' then 'ia_aceptada' else 'ia_corregida' end, left(coalesce(d ->> 'nota', ''), 1000), p_quien, coalesce(p_quien_nombre, ''));
    v_validados := v_validados + 1;
  end loop;
  return jsonb_build_object('validados', v_validados, 'omitidos', v_omitidos, 'porcentaje', true);
end;
$$;

revoke all on function public.i360_validar_resultados(text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.i360_validar_resultados(text, jsonb, text, text) to service_role;

insert into public.i360_migraciones (bloque, descripcion)
values (14, '% de ejecución de cada elemento en los estados validados y en las decisiones sobre la IA')
on conflict (bloque) do nothing;

-- =====================================================================================================
-- Bloque 15 · Datos del modelo por elemento y disciplina de cada modelo (09-12-2026, curva S fase 2)
-- i360_elementos_modelo: lo que el visor 3D dice de cada elemento vinculado en el Presupuesto, por
-- IFCGUID: clase IFC, nombre, tipo (familia en el modelo), su caja y la torre y el piso que le dan los
-- elementos de referencia de los pisos (bloque 10; vacíos = sin piso). Se lee con el botón «Leer datos
-- del modelo» del panel del visor; leer otra vez actualiza la fila con lo que trae el modelo (y avisa
-- cuántos cambiaron). Nada se escribe en el modelo (regla 1 del dueño) y nada se borra.
-- i360_modelos: la disciplina de cada modelo (EST, ARQ, HID, ELE, MEC, OTR), la elige una persona en
-- ⚙ Configuración (la app la sugiere por el nombre del archivo). Al cambiarla, la fila anterior queda
-- inactiva con su motivo. Se puede ejecutar varias veces.
-- =====================================================================================================
create table if not exists public.i360_elementos_modelo (
  id                 uuid          primary key,
  project_id         text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  model_id           text          not null check (char_length(model_id) between 1 and 100),
  ifc_guid           text          not null check (char_length(ifc_guid) between 1 and 64),
  -- Nombre del archivo del modelo cuando se leyó.
  modelo             text          not null default '' check (char_length(modelo) <= 300),
  clase              text          not null default '' check (char_length(clase) <= 100),
  nombre             text          not null default '' check (char_length(nombre) <= 300),
  tipo               text          not null default '' check (char_length(tipo) <= 300),
  -- {"min": [x, y, z], "max": [x, y, z]} en metros del modelo; null si el visor no la dio.
  caja               jsonb         check (caja is null or jsonb_typeof(caja) = 'object'),
  torre              text          not null default '' check (char_length(torre) <= 10),
  piso               text          not null default '' check (char_length(piso) <= 10),
  leido              timestamptz   not null default now(),
  leido_por          text          not null,
  creado             timestamptz   not null default now(),
  creado_por         text          not null
);
create unique index if not exists i360_elementos_modelo_guid on public.i360_elementos_modelo (project_id, model_id, ifc_guid);

create table if not exists public.i360_modelos (
  id                 uuid          primary key,
  project_id         text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  model_id           text          not null check (char_length(model_id) between 1 and 100),
  nombre             text          not null default '' check (char_length(nombre) <= 300),
  disciplina         text          not null check (disciplina in ('EST', 'ARQ', 'HID', 'ELE', 'MEC', 'OTR')),
  activo             boolean       not null default true,
  motivo             text          not null default '' check (char_length(motivo) <= 300),
  version            integer       not null default 1,
  creado             timestamptz   not null default now(),
  creado_por         text          not null,
  actualizado        timestamptz   not null default now(),
  actualizado_por    text
);
create unique index if not exists i360_modelos_activo on public.i360_modelos (project_id, model_id) where activo;

alter table public.i360_elementos_modelo enable row level security;
alter table public.i360_modelos enable row level security;
revoke all on public.i360_elementos_modelo from anon, authenticated;
revoke all on public.i360_modelos from anon, authenticated;
-- Sin "delete" (nada se borra).
grant select, insert, update on public.i360_elementos_modelo to service_role;
grant select, insert, update on public.i360_modelos to service_role;

insert into public.i360_migraciones (bloque, descripcion)
values (15, 'Datos del modelo por elemento (clase, nombre, tipo, torre y piso) y disciplina de cada modelo')
on conflict (bloque) do nothing;

-- =====================================================================================================
-- Bloque 16 · Encargo para el visor 3D: resaltar elementos pedidos desde la página del proyecto
-- (09-12-2026, curva S fase 3)
-- La página del proyecto no ve el visor: «Resaltar en el modelo 3D» de la curva S deja aquí los
-- elementos (por IFCGUID) para la persona que lo pidió y abre el visor; el panel Inspección 360° los
-- toma una sola vez al abrirse (marca "tomada") y los selecciona en el modelo. Una fila por persona y
-- proyecto: un pedido nuevo reemplaza al anterior. Vence a los 30 minutos. Nada se borra.
-- Se puede ejecutar varias veces.
-- =====================================================================================================
create table if not exists public.i360_vistas (
  project_id         text          not null check (project_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  user_id            text          not null check (char_length(user_id) between 1 and 200),
  titulo             text          not null default '' check (char_length(titulo) <= 200),
  -- [{"modelId": "...", "guid": "..."}], hasta 5000.
  elementos          jsonb         not null check (jsonb_typeof(elementos) = 'array' and jsonb_array_length(elementos) <= 5000),
  creado             timestamptz   not null default now(),
  -- Cuándo lo tomó el panel del visor (null: pendiente).
  tomada             timestamptz,
  primary key (project_id, user_id)
);

alter table public.i360_vistas enable row level security;
revoke all on public.i360_vistas from anon, authenticated;
-- Sin "delete" (nada se borra).
grant select, insert, update on public.i360_vistas to service_role;

insert into public.i360_migraciones (bloque, descripcion)
values (16, 'Encargo para el visor 3D: resaltar los elementos pedidos desde la curva S')
on conflict (bloque) do nothing;

-- =====================================================================================================
-- Bloque 17 · Foto validada antes que elemento validado (14-12-2026, rediseño de Programación fase 2)
-- Regla del dueño: el inspector valida primero la foto; solo desde una foto validada se valida (o se
-- corrige a mano) el estado de un elemento, y el corte de la programación solo cuenta esos estados.
-- Validan los administradores del proyecto y los inspectores que ellos marquen en ⚙ Configuración.
-- Una foto validada no se des-valida (se puede anular con su motivo, como siempre). Los estados ya
-- guardados no se tocan; los que no vienen de una foto validada no cuentan en el corte.
-- Se puede ejecutar varias veces. Nada se borra.
-- =====================================================================================================
alter table public.i360_config add column if not exists inspectores text[] not null default '{}';

alter table public.i360_capturas add column if not exists validada_en         timestamptz;
alter table public.i360_capturas add column if not exists validada_por        text;
alter table public.i360_capturas add column if not exists validada_por_nombre text not null default '';
alter table public.i360_capturas add column if not exists validacion_nota     text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'i360_capturas_validada' and conrelid = 'public.i360_capturas'::regclass) then
    alter table public.i360_capturas add constraint i360_capturas_validada check (
      (validada_en is null) = (validada_por is null)
      and (validada_en is null or estado in ('lista', 'anulada'))
      and char_length(validacion_nota) <= 1000);
  end if;
end;
$$;
create index if not exists i360_capturas_validadas on public.i360_capturas (project_id, validada_en) where validada_en is not null;

-- A validated photo stays validated: who and when cannot change.
create or replace function public.i360_validacion_fija()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.validada_en is not null and (new.validada_en is distinct from old.validada_en or new.validada_por is distinct from old.validada_por) then
    raise exception 'i360:foto-ya-validada';
  end if;
  return new;
end;
$$;
drop trigger if exists i360_capturas_validacion_fija on public.i360_capturas;
create trigger i360_capturas_validacion_fija before update on public.i360_capturas
  for each row execute function public.i360_validacion_fija();

-- A new state of an element needs a validated, ready photo of the project.
create or replace function public.i360_estado_con_foto()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.captura_id is null or not exists (
    select 1 from public.i360_capturas c
     where c.project_id = new.project_id and c.id = new.captura_id and c.estado = 'lista' and c.validada_en is not null) then
    raise exception 'i360:foto-sin-validar';
  end if;
  return new;
end;
$$;
drop trigger if exists i360_estados_con_foto on public.i360_estados;
create trigger i360_estados_con_foto before insert on public.i360_estados
  for each row execute function public.i360_estado_con_foto();

-- Same as in bloque 14, but a result whose photo is not validated is skipped (counted in sin_foto).
-- It answers "foto_validada": true so the server knows this version is the one in force.
create or replace function public.i360_validar_resultados(p_project_id text, p_decisiones jsonb, p_quien text, p_quien_nombre text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d jsonb;
  r public.i360_resultados_ia%rowtype;
  v_validados integer := 0;
  v_omitidos integer := 0;
  v_sin_foto integer := 0;
  v_decision text;
  v_estado text;
  v_pct smallint;
begin
  for d in select * from jsonb_array_elements(coalesce(p_decisiones, '[]'::jsonb)) loop
    select * into r from public.i360_resultados_ia
     where project_id = p_project_id and id = (d ->> 'id')::uuid
     for update;
    if not found or r.decision is not null then
      v_omitidos := v_omitidos + 1;
      continue;
    end if;
    if not exists (select 1 from public.i360_capturas c
                    where c.project_id = p_project_id and c.id = r.captura_id and c.estado = 'lista' and c.validada_en is not null) then
      v_sin_foto := v_sin_foto + 1;
      continue;
    end if;
    v_estado := d ->> 'estado';
    v_pct := case v_estado
               when 'no_iniciado' then 0
               when 'ejecutado_visualmente' then 100
               when 'en_ejecucion' then nullif(d ->> 'porcentaje', '')::smallint
               else null
             end;
    v_decision := case when v_estado = r.estado_propuesto then 'aceptado' else 'corregido' end;
    update public.i360_resultados_ia
       set decision = v_decision, estado_final = v_estado, porcentaje_final = v_pct, decidido_por = p_quien,
           decidido_por_nombre = coalesce(p_quien_nombre, ''), decidido_en = now(), nota = left(coalesce(d ->> 'nota', ''), 1000)
     where id = r.id;
    insert into public.i360_estados (id, project_id, model_id, ifc_guid, estado, porcentaje, punto_id, captura_id, resultado_id, fuente, nota, validado_por, validado_por_nombre)
    values (gen_random_uuid(), p_project_id, r.model_id, r.ifc_guid, v_estado, v_pct, r.punto_id, r.captura_id, r.id,
            case when v_decision = 'aceptado' then 'ia_aceptada' else 'ia_corregida' end, left(coalesce(d ->> 'nota', ''), 1000), p_quien, coalesce(p_quien_nombre, ''));
    v_validados := v_validados + 1;
  end loop;
  return jsonb_build_object('validados', v_validados, 'omitidos', v_omitidos, 'sin_foto', v_sin_foto, 'porcentaje', true, 'foto_validada', true);
end;
$$;

revoke all on function public.i360_validar_resultados(text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.i360_validar_resultados(text, jsonb, text, text) to service_role;

insert into public.i360_migraciones (bloque, descripcion)
values (17, 'Foto validada por el inspector antes de validar el estado de un elemento; inspectores en la configuración')
on conflict (bloque) do nothing;
