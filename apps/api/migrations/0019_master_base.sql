-- 0019: base do portal Master (SemReservas tecnologia): papéis, MFA obrigatório e funções próprias, todas auditadas.
-- O Master NUNCA lê tabelas direto: age só por estas funções, que conferem no servidor (1) que quem chama é administrador da plataforma
-- ativo, (2) o papel, e (3) que entrou com segunda etapa (MFA, aal2). Idempotente. Não altera migrações antigas.

alter table platform_admins add column if not exists role text not null default 'admin' check (role in ('admin','ops','support','finance','readonly'));
alter table platform_admins add column if not exists active boolean not null default true;
alter table platform_admins add column if not exists created_by uuid;

-- o restaurante pode ser encerrado (guarda dados; o app para de atender)
alter table tenants drop constraint if exists tenants_status_check;
alter table tenants add constraint tenants_status_check check (status in ('draft','trial','active','paused','closed'));

-- ───────── guarda comum (interna: ninguém chama direto) ─────────
create or replace function _master_guard(p_roles text[]) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_role text; v_aal text := coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'aal', '');
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select role into v_role from platform_admins where user_id = auth.uid() and active;
  if v_role is null then raise exception 'not_master'; end if;
  if v_aal <> 'aal2' then raise exception 'mfa_required'; end if;
  if not (v_role = any (p_roles)) then raise exception 'forbidden'; end if;
  return v_role;
end $$;

-- Mostra à própria pessoa se ela é do Master e se já passou pela segunda etapa (serve para guiar o login). Não revela mais nada.
create or replace function master_status() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_role text; v_aal text := coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'aal', '');
begin
  if auth.uid() is null then return jsonb_build_object('master', false); end if;
  select role into v_role from platform_admins where user_id = auth.uid() and active;
  return jsonb_build_object('master', v_role is not null, 'role', v_role, 'mfa', v_aal = 'aal2');
end $$;

-- ───────── Visão geral ─────────
create or replace function master_overview() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r text := _master_guard(array['admin','ops','support','finance','readonly']);
begin
  return jsonb_build_object(
    'por_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from tenants group by status) s), '{}'::jsonb),
    'novos_30d', (select count(*) from tenants where created_at >= now() - interval '30 days'),
    'sem_dono', (select count(*) from tenants t where t.status in ('trial','active') and not exists (select 1 from tenant_user_roles x where x.tenant_id = t.id and x.role = 'owner')),
    'sem_placa', (select count(*) from tenants t where t.status in ('trial','active') and not exists (select 1 from access_points a where a.tenant_id = t.id)),
    'acoes_24h', (select count(*) from audit_logs where created_at >= now() - interval '24 hours'),
    'admins', (select count(*) from platform_admins where active));
end $$;

-- ───────── Estabelecimentos ─────────
create or replace function master_tenants_list(p_search text default null, p_status text default null)
returns table (id uuid, slug text, name text, establishment_type text, status text, created_at timestamptz, owners bigint, tables_n bigint, modules_on bigint)
language plpgsql stable security definer set search_path = public as $$
declare r text := _master_guard(array['admin','ops','support','finance','readonly']);
begin
  return query select t.id, t.slug, t.name, t.establishment_type, t.status, t.created_at,
      (select count(*) from tenant_user_roles x where x.tenant_id = t.id and x.role = 'owner'),
      (select count(*) from venue_tables v where v.tenant_id = t.id),
      (select count(*) from tenant_modules m where m.tenant_id = t.id and m.enabled)
    from tenants t
    where (p_status is null or t.status = p_status) and (coalesce(trim(p_search), '') = '' or t.name ilike '%' || trim(p_search) || '%' or t.slug ilike '%' || trim(p_search) || '%')
    order by t.created_at desc limit 300;
end $$;

create or replace function master_tenant_get(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r text := _master_guard(array['admin','ops','support','finance','readonly']); t tenants; pessoais boolean := r in ('admin','ops','support');
begin
  select * into t from tenants where id = p_id; if not found then return null; end if;
  return jsonb_build_object('id', t.id, 'slug', t.slug, 'name', t.name, 'type', t.establishment_type, 'status', t.status, 'created_at', t.created_at,
    'modules', coalesce((select jsonb_object_agg(module, enabled) from tenant_modules where tenant_id = t.id), '{}'::jsonb),
    'owners', case when pessoais then coalesce((select jsonb_agg(u.email order by u.email) from tenant_user_roles x join auth.users u on u.id = x.user_id where x.tenant_id = t.id and x.role = 'owner'), '[]'::jsonb) else null end,
    'tables', (select count(*) from venue_tables where tenant_id = t.id),
    'plates', (select count(*) from access_points where tenant_id = t.id),
    'members', (select count(*) from club_members where tenant_id = t.id));
end $$;

create or replace function master_tenant_set_status(p_id uuid, p_status text, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare r text := _master_guard(array['admin','ops']); t tenants;
begin
  if p_status not in ('draft','trial','active','paused','closed') or coalesce(length(trim(p_reason)), 0) < 5 then return false; end if;
  select * into t from tenants where id = p_id; if not found then return false; end if;
  if (p_status = 'closed' or t.status = 'closed') and r <> 'admin' then raise exception 'forbidden'; end if;   -- encerrar e reabrir: só o Administrador
  if t.status = p_status then return true; end if;
  update tenants set status = p_status where id = p_id;
  perform _audit(p_id, 'master_tenant_status', jsonb_build_object('before', t.status, 'after', p_status, 'reason', trim(p_reason)));
  return true;
end $$;

-- ───────── Módulos ─────────
create or replace function master_modules_get(p_id uuid) returns table (module text, enabled boolean)
language plpgsql stable security definer set search_path = public as $$
declare r text := _master_guard(array['admin','ops','support','finance','readonly']);
begin
  return query select m.module, m.enabled from tenant_modules m where m.tenant_id = p_id order by m.module;
end $$;

create or replace function master_module_set(p_id uuid, p_module text, p_enabled boolean, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare r text := _master_guard(array['admin','ops']); antes boolean;
begin
  if coalesce(length(trim(p_reason)), 0) < 5 or p_enabled is null then return false; end if;
  if not exists (select 1 from tenants where id = p_id) then return false; end if;
  select enabled into antes from tenant_modules where tenant_id = p_id and module = p_module;
  insert into tenant_modules (tenant_id, module, enabled) values (p_id, p_module, p_enabled)
    on conflict (tenant_id, module) do update set enabled = excluded.enabled;      -- a restrição da tabela recusa módulo que não existe
  perform _audit(p_id, 'master_module_set', jsonb_build_object('module', p_module, 'before', antes, 'after', p_enabled, 'reason', trim(p_reason)));
  return true;
end $$;

-- ───────── Auditoria ─────────
create or replace function master_audit_list(p_tenant uuid default null, p_limit int default 100, p_before bigint default null)
returns table (id bigint, tenant_id uuid, tenant_name text, actor text, action text, detail jsonb, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare r text := _master_guard(array['admin','ops','support','finance','readonly']); pessoais boolean := r in ('admin','ops','support');
begin
  return query select a.id, a.tenant_id, t.name, case when not pessoais then null when a.actor_id is null then 'sistema' else coalesce(u.email::text, 'removido') end,
      a.action, a.detail, a.created_at
    from audit_logs a left join tenants t on t.id = a.tenant_id left join auth.users u on u.id = a.actor_id
    where (p_tenant is null or a.tenant_id = p_tenant) and (p_before is null or a.id < p_before)
    order by a.id desc limit least(greatest(coalesce(p_limit, 100), 1), 300);
end $$;

-- ───────── Usuários do Master (só o Administrador) ─────────
create or replace function master_admins_list() returns table (user_id uuid, email text, role text, active boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare r text := _master_guard(array['admin']);
begin
  return query select p.user_id, u.email::text, p.role, p.active, p.created_at from platform_admins p join auth.users u on u.id = p.user_id order by p.created_at;
end $$;

create or replace function master_admin_set(p_email text, p_role text) returns text
language plpgsql security definer set search_path = public as $$
declare r text := _master_guard(array['admin']); v_user uuid; antes text;
begin
  if p_role not in ('admin','ops','support','finance','readonly') then return 'invalid_role'; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(coalesce(p_email, ''))) limit 1;
  if v_user is null then return 'not_found'; end if;                              -- a pessoa precisa já ter entrado no sistema uma vez
  select role into antes from platform_admins where user_id = v_user;
  if v_user = auth.uid() and p_role <> 'admin' then return 'self'; end if;        -- ninguém rebaixa a si mesmo (evita ficar sem Administrador)
  insert into platform_admins (user_id, role, active, created_by) values (v_user, p_role, true, auth.uid())
    on conflict (user_id) do update set role = excluded.role, active = true;
  perform _audit(null, 'master_admin_set', jsonb_build_object('user', v_user, 'before', antes, 'after', p_role));
  return 'ok';
end $$;

create or replace function master_admin_remove(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r text := _master_guard(array['admin']); antes text;
begin
  if p_user = auth.uid() then return 'self'; end if;
  select role into antes from platform_admins where user_id = p_user and active; if antes is null then return 'not_found'; end if;
  if antes = 'admin' and (select count(*) from platform_admins where active and role = 'admin') <= 1 then return 'last_admin'; end if;
  update platform_admins set active = false where user_id = p_user;
  perform _audit(null, 'master_admin_removed', jsonb_build_object('user', p_user, 'before', antes));
  return 'ok';
end $$;

revoke execute on function _master_guard(text[]), master_status(), master_overview(), master_tenants_list(text,text), master_tenant_get(uuid), master_tenant_set_status(uuid,text,text),
  master_modules_get(uuid), master_module_set(uuid,text,boolean,text), master_audit_list(uuid,int,bigint), master_admins_list(), master_admin_set(text,text), master_admin_remove(uuid) from public, anon, authenticated;
grant execute on function master_status(), master_overview(), master_tenants_list(text,text), master_tenant_get(uuid), master_tenant_set_status(uuid,text,text),
  master_modules_get(uuid), master_module_set(uuid,text,boolean,text), master_audit_list(uuid,int,bigint), master_admins_list(), master_admin_set(text,text), master_admin_remove(uuid) to authenticated;
