-- Publicar entre proyectos: carpetas de recepción, publicaciones, archivos
-- seguidos y actividad. Los archivos nunca se guardan aquí: viven en Trimble
-- Connect; aquí solo queda qué se publicó, adónde y qué versión se copió.
-- Re-ejecutable: se puede correr varias veces en el SQL Editor sin perder datos.
-- RLS activo y sin políticas: solo el servidor (service_role) lee y escribe.

-- La carpeta donde llega lo que un proyecto origen publica en este proyecto
-- (destino). La define un administrador del destino; una por proyecto origen.
-- No se borra: se desactiva.
create table if not exists public.publicar_recepciones (
  id uuid primary key default gen_random_uuid(),
  destino_proyecto text not null,
  origen_proyecto text not null,
  origen_nombre text not null default '',
  carpeta_id text not null,
  carpeta_ruta text not null default '',
  activa boolean not null default true,
  actualizado timestamptz not null default now(),
  actualizado_por text,
  actualizado_por_id text,
  unique (destino_proyecto, origen_proyecto)
);

-- Un documento o una carpeta del origen publicado en un destino. No se borra:
-- se detiene (deja de actualizarse) o queda retirada (ya no está en el origen).
create table if not exists public.publicar_publicaciones (
  id uuid primary key default gen_random_uuid(),
  origen_proyecto text not null,
  origen_nombre text not null default '',
  destino_proyecto text not null,
  destino_nombre text not null default '',
  tipo text not null check (tipo in ('archivo', 'carpeta')),
  -- Id del archivo o de la carpeta en el origen.
  item_id text not null,
  nombre text not null,
  ruta text not null default '',
  estado text not null default 'activa' check (estado in ('activa', 'detenida', 'retirada')),
  -- Dónde quedó en el destino (se fija con la primera copia).
  destino_carpeta_id text,
  destino_carpeta_ruta text not null default '',
  nota text not null default '',
  publicado timestamptz not null default now(),
  publicado_por text,
  publicado_por_id text,
  revisado timestamptz,
  unique (origen_proyecto, destino_proyecto, item_id)
);

create index if not exists publicar_publicaciones_origen on public.publicar_publicaciones (origen_proyecto);
create index if not exists publicar_publicaciones_destino on public.publicar_publicaciones (destino_proyecto);

-- Cada archivo que sigue una publicación (uno si se publicó un archivo; los de
-- la carpeta y sus subcarpetas si se publicó una carpeta) y la última versión
-- copiada. "en_curso_hasta" evita que dos personas copien el mismo archivo a
-- la vez; "copiando_*" guarda qué versión del origen va en la subida abierta.
create table if not exists public.publicar_archivos (
  id uuid primary key default gen_random_uuid(),
  publicacion_id uuid not null references public.publicar_publicaciones (id),
  origen_file_id text not null,
  nombre text not null,
  -- Subcarpeta dentro de la carpeta publicada ("Estructura/Detalles"); vacía en la raíz.
  subcarpeta text not null default '',
  origen_version_id text,
  origen_revision integer,
  destino_file_id text,
  destino_version_id text,
  destino_revision integer,
  -- pendiente · al-dia · diferencia (distinto en el destino, espera decisión) ·
  -- conservado (alguien dejó la versión del destino) · falta (ya no está en el
  -- destino; no se copia solo) · retirado (ya no está en el origen) · error
  estado text not null default 'pendiente' check (estado in ('pendiente', 'al-dia', 'diferencia', 'conservado', 'falta', 'retirado', 'error')),
  mensaje text not null default '',
  en_curso_hasta timestamptz,
  copiando_upload_id text,
  copiando_version_id text,
  copiando_revision integer,
  -- La versión que se vio en el destino cuando resultó distinta (para reemplazar solo esa).
  diferencia_version_id text,
  actualizado timestamptz not null default now(),
  unique (publicacion_id, origen_file_id)
);

create index if not exists publicar_archivos_publicacion on public.publicar_archivos (publicacion_id);

-- Actividad: solo se agregan filas, nunca se cambian ni se borran.
create table if not exists public.publicar_actividad (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  origen_proyecto text not null,
  destino_proyecto text not null,
  origen_nombre text not null default '',
  destino_nombre text not null default '',
  publicacion_id uuid,
  -- recepcion · recepcion-desactivada · publicar · copiar · actualizar ·
  -- diferencia · reemplazar · conservar · falta · recopiar · retirado ·
  -- detener · reanudar · error
  accion text not null,
  usuario text,
  usuario_id text,
  nombre text not null default '',
  version_origen integer,
  version_destino integer,
  nota text not null default '',
  resultado text not null default 'ok' check (resultado in ('ok', 'aviso', 'error'))
);

create index if not exists publicar_actividad_origen on public.publicar_actividad (origen_proyecto, creado desc);
create index if not exists publicar_actividad_destino on public.publicar_actividad (destino_proyecto, creado desc);

-- Agregadas después de la primera versión (se pueden correr sobre tablas ya creadas).
alter table public.publicar_recepciones add column if not exists destino_nombre text not null default '';

-- Estados «conservado» y «falta» (las tablas creadas antes no los aceptaban).
alter table public.publicar_archivos drop constraint if exists publicar_archivos_estado_check;
alter table public.publicar_archivos add constraint publicar_archivos_estado_check
  check (estado in ('pendiente', 'al-dia', 'diferencia', 'conservado', 'falta', 'retirado', 'error'));
-- La versión del origen contra la que se vio la diferencia.
alter table public.publicar_archivos add column if not exists diferencia_origen_version_id text;
alter table public.publicar_archivos add column if not exists diferencia_origen_revision integer;

-- La carpeta que eligió quien publicó. Vacía en lo publicado antes: esas siguen
-- con la carpeta de recepción. "destino_carpeta_id" sigue siendo dónde quedó
-- (dentro de esta, una carpeta con el nombre de la carpeta publicada).
alter table public.publicar_publicaciones add column if not exists carpeta_destino_id text;
alter table public.publicar_publicaciones add column if not exists carpeta_destino_ruta text not null default '';
-- «mantener»: cada versión nueva se copia. «una-vez»: se copia y se detiene sola.
alter table public.publicar_publicaciones add column if not exists modo text not null default 'mantener';
alter table public.publicar_publicaciones drop constraint if exists publicar_publicaciones_modo_check;
alter table public.publicar_publicaciones add constraint publicar_publicaciones_modo_check check (modo in ('mantener', 'una-vez'));
alter table public.publicar_publicaciones add column if not exists proposito text;
alter table public.publicar_publicaciones drop constraint if exists publicar_publicaciones_proposito_check;
alter table public.publicar_publicaciones add constraint publicar_publicaciones_proposito_check
  check (proposito is null or proposito in ('informacion', 'coordinacion', 'construccion'));
-- «manual»: se revisa al abrir la extensión, como siempre. Las demás, cuando
-- llega "proxima_revision_en" (un día de Colombia).
alter table public.publicar_publicaciones add column if not exists frecuencia text not null default 'manual';
alter table public.publicar_publicaciones drop constraint if exists publicar_publicaciones_frecuencia_check;
alter table public.publicar_publicaciones add constraint publicar_publicaciones_frecuencia_check
  check (frecuencia in ('manual', 'diaria', 'semanal', 'mensual'));
alter table public.publicar_publicaciones add column if not exists proxima_revision_en date;

-- Paquetes: lo que se publica seguido, guardado para no volver a elegirlo. No
-- se borran: se desactivan. "carpeta_autorizada": lo guardó alguien con
-- acceso completo en la carpeta destino, así que quien no pertenece a ese
-- proyecto también puede publicar en ella.
create table if not exists public.paquetes_publicacion (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  proyecto_origen_id text not null,
  -- [{ tipo: "archivo" | "carpeta", id, nombre, ruta }]
  elementos jsonb not null default '[]'::jsonb check (jsonb_typeof(elementos) = 'array'),
  proyecto_destino_id text not null,
  proyecto_destino_nombre text not null default '',
  carpeta_destino_id text not null,
  carpeta_destino_ruta text not null default '',
  carpeta_autorizada boolean not null default false,
  proposito text check (proposito is null or proposito in ('informacion', 'coordinacion', 'construccion')),
  frecuencia text not null default 'manual' check (frecuencia in ('manual', 'diaria', 'semanal', 'mensual')),
  activo boolean not null default true,
  creado_por text,
  creado_por_id text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create index if not exists paquetes_publicacion_origen on public.paquetes_publicacion (proyecto_origen_id) where activo;

-- La cuenta técnica (un usuario de Trimble propio de la herramienta, invitado
-- a los proyectos que publican y reciben): hace las copias cuando nadie es
-- miembro de los dos proyectos. Una sola fila; las sesiones van cifradas con
-- una clave que solo tiene el servidor. Al desconectarla se borra la fila.
create table if not exists public.publicar_cuenta (
  id smallint primary key default 1 check (id = 1),
  refresh_cifrado text not null,
  access_cifrado text,
  access_expira timestamptz,
  cuenta_id text,
  cuenta_nombre text not null default '',
  cuenta_email text not null default '',
  conectada_por text,
  conectada_en timestamptz not null default now(),
  renovada_en timestamptz not null default now(),
  -- Quién está renovando la sesión ahora (los refresh tokens son de un solo uso).
  turno_hasta timestamptz
);

-- La cuenta conectada de cada pareja de proyectos (origen → destino): la de
-- alguien que pertenece a los dos. Si una pareja no tiene la suya, se usa la
-- de arriba (publicar_cuenta), que sigue funcionando igual.
create table if not exists public.publicar_cuentas (
  origen_proyecto text not null,
  destino_proyecto text not null,
  refresh_cifrado text not null,
  access_cifrado text,
  access_expira timestamptz,
  cuenta_id text,
  cuenta_nombre text not null default '',
  cuenta_email text not null default '',
  conectada_por text,
  conectada_por_id text,
  conectada_en timestamptz not null default now(),
  renovada_en timestamptz not null default now(),
  turno_hasta timestamptz,
  primary key (origen_proyecto, destino_proyecto)
);

-- Inicios de conexión de la cuenta técnica pendientes (OAuth): duran 10 minutos.
create table if not exists public.publicar_oauth_estados (
  state text primary key,
  verifier text not null,
  redirect_uri text not null,
  creado_por text,
  expira timestamptz not null
);
-- Para qué pareja es (vacío: la cuenta de todas) y quién la empezó.
alter table public.publicar_oauth_estados add column if not exists origen_proyecto text;
alter table public.publicar_oauth_estados add column if not exists destino_proyecto text;
alter table public.publicar_oauth_estados add column if not exists creado_por_id text;

alter table public.publicar_cuentas enable row level security;
revoke all on public.publicar_cuentas from anon, authenticated;
grant select, insert, update, delete on public.publicar_cuentas to service_role;
alter table public.publicar_cuenta enable row level security;
alter table public.publicar_oauth_estados enable row level security;
revoke all on public.publicar_cuenta from anon, authenticated;
revoke all on public.publicar_oauth_estados from anon, authenticated;
grant select, insert, update, delete on public.publicar_cuenta to service_role;
grant select, insert, update, delete on public.publicar_oauth_estados to service_role;

alter table public.publicar_recepciones enable row level security;
alter table public.publicar_publicaciones enable row level security;
alter table public.publicar_archivos enable row level security;
alter table public.publicar_actividad enable row level security;
alter table public.paquetes_publicacion enable row level security;

revoke all on public.paquetes_publicacion from anon, authenticated;
revoke all on public.publicar_recepciones from anon, authenticated;
revoke all on public.publicar_publicaciones from anon, authenticated;
revoke all on public.publicar_archivos from anon, authenticated;
revoke all on public.publicar_actividad from anon, authenticated;

-- Sin "delete": las definiciones se desactivan y la actividad no se toca.
revoke delete, truncate on table public.publicar_recepciones from public, anon, authenticated, service_role;
revoke delete, truncate on table public.publicar_publicaciones from public, anon, authenticated, service_role;
revoke delete, truncate on table public.publicar_archivos from public, anon, authenticated, service_role;
revoke delete, truncate on table public.paquetes_publicacion from public, anon, authenticated, service_role;
grant select, insert, update on public.paquetes_publicacion to service_role;
revoke update, delete, truncate on table public.publicar_actividad from public, anon, authenticated, service_role;
grant select, insert, update on public.publicar_recepciones to service_role;
grant select, insert, update on public.publicar_publicaciones to service_role;
grant select, insert, update on public.publicar_archivos to service_role;
grant select, insert on public.publicar_actividad to service_role;
