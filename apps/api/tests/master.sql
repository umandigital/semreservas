-- Testes de 0019: Master. Papéis, MFA obrigatório, isolamento (dono de restaurante não entra), privacidade (Financeiro sem e-mails) e auditoria.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000f1001','adm@master.test'),('00000000-0000-0000-0000-0000000f1002','ops@master.test'),('00000000-0000-0000-0000-0000000f1003','sup@master.test'),
 ('00000000-0000-0000-0000-0000000f1004','fin@master.test'),('00000000-0000-0000-0000-0000000f1005','ro@master.test'),('00000000-0000-0000-0000-0000000f1006','dono@rest.test'),
 ('00000000-0000-0000-0000-0000000f1007','novo@master.test'),('00000000-0000-0000-0000-0000000f1008','adm2@master.test');
insert into platform_admins (user_id, role) values ('00000000-0000-0000-0000-0000000f1001','admin'),('00000000-0000-0000-0000-0000000f1002','ops'),('00000000-0000-0000-0000-0000000f1003','support'),
 ('00000000-0000-0000-0000-0000000f1004','finance'),('00000000-0000-0000-0000-0000000f1005','readonly');
insert into tenants (id, slug, name, establishment_type, status) values ('00000000-0000-0000-0000-00000000f0a1','mst-a','Master A','a_la_carte','trial');
insert into tenant_user_roles values ('00000000-0000-0000-0000-00000000f0a1','00000000-0000-0000-0000-0000000f1006','owner');
insert into tenant_modules (tenant_id, module, enabled) values ('00000000-0000-0000-0000-00000000f0a1','waiter_call',true),('00000000-0000-0000-0000-00000000f0a1','loyalty',true);

-- anônimo não chama nada
set local role anon;
do $$ begin
  begin perform master_overview(); raise exception 'FALHA: anon viu a visão geral'; exception when insufficient_privilege then null; end;
  begin perform * from master_tenants_list(); raise exception 'FALHA: anon listou restaurantes'; exception when insufficient_privilege then null; end;
  begin perform master_admin_set('x@y.z','admin'); raise exception 'FALHA: anon mexeu em administradores'; exception when insufficient_privilege then null; end;
  begin perform master_status(); raise exception 'FALHA: anon chamou master_status'; exception when insufficient_privilege then null; end;
end $$;
reset role; set local role authenticated;

-- dono de restaurante (não é do Master): nada funciona, mesmo com MFA
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000f1006'; set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000f1006","aal":"aal2"}';
do $$ begin
  begin perform master_overview(); raise exception 'FALHA: dono viu o Master'; exception when raise_exception then if sqlerrm <> 'not_master' then raise; end if; end;
  begin perform master_tenant_set_status('00000000-0000-0000-0000-00000000f0a1','paused','teste de dono'); raise exception 'FALHA: dono pausou restaurante'; exception when raise_exception then if sqlerrm <> 'not_master' then raise; end if; end;
  if (master_status()->>'master')::boolean then raise exception 'FALHA: dono aparece como do Master'; end if;
end $$;

-- administrador SEM a segunda etapa (aal1): bloqueado
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000f1001'; set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000f1001","aal":"aal1"}';
do $$ begin
  begin perform master_overview(); raise exception 'FALHA: administrador sem MFA entrou'; exception when raise_exception then if sqlerrm <> 'mfa_required' then raise; end if; end;
  if (master_status()->>'master')::boolean is not true or (master_status()->>'mfa')::boolean is not false then raise exception 'FALHA: master_status sem MFA'; end if;
end $$;

-- administrador com MFA
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000f1001","aal":"aal2"}';
do $$ declare o jsonb; g jsonb; begin
  o := master_overview(); if (o->'por_status'->>'trial')::int < 1 then raise exception 'FALHA: visão geral sem o restaurante em trial'; end if;
  if not exists (select 1 from master_tenants_list('master a', null) where id = '00000000-0000-0000-0000-00000000f0a1') then raise exception 'FALHA: busca por nome'; end if;
  if exists (select 1 from master_tenants_list('xyz-inexistente', null)) then raise exception 'FALHA: busca devolveu o que não devia'; end if;
  g := master_tenant_get('00000000-0000-0000-0000-00000000f0a1'); if g->'owners'->>0 <> 'dono@rest.test' then raise exception 'FALHA: administrador não vê o e-mail do dono'; end if;
  if master_tenant_set_status('00000000-0000-0000-0000-00000000f0a1','paused','abc') then raise exception 'FALHA: motivo curto aceito'; end if;
  if master_tenant_set_status('00000000-0000-0000-0000-00000000f0a1','xyz','motivo valido') then raise exception 'FALHA: status inválido aceito'; end if;
  if not master_tenant_set_status('00000000-0000-0000-0000-00000000f0a1','paused','pedido do dono') then raise exception 'FALHA: pausar'; end if;
  if not master_tenant_set_status('00000000-0000-0000-0000-00000000f0a1','active','retomou') then raise exception 'FALHA: reativar'; end if;
  if not master_module_set('00000000-0000-0000-0000-00000000f0a1','loyalty',false,'cliente não quer') then raise exception 'FALHA: desligar módulo'; end if;
  if (select enabled from master_modules_get('00000000-0000-0000-0000-00000000f0a1') where module = 'loyalty') then raise exception 'FALHA: módulo continua ligado'; end if;
  begin perform master_module_set('00000000-0000-0000-0000-00000000f0a1','modulo_que_nao_existe',true,'teste invalido'); raise exception 'FALHA: módulo inexistente aceito'; exception when check_violation then null; end;
end $$;

-- Operações: muda status e módulos, mas não encerra e não gerencia o Master
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000f1002'; set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000f1002","aal":"aal2"}';
do $$ begin
  if not master_tenant_set_status('00000000-0000-0000-0000-00000000f0a1','paused','manutenção') then raise exception 'FALHA: Operações não pausou'; end if;
  begin perform master_tenant_set_status('00000000-0000-0000-0000-00000000f0a1','closed','encerrar sem poder'); raise exception 'FALHA: Operações encerrou'; exception when raise_exception then if sqlerrm <> 'forbidden' then raise; end if; end;
  begin perform * from master_admins_list(); raise exception 'FALHA: Operações listou administradores'; exception when raise_exception then if sqlerrm <> 'forbidden' then raise; end if; end;
  begin perform master_admin_set('novo@master.test','admin'); raise exception 'FALHA: Operações criou administrador'; exception when raise_exception then if sqlerrm <> 'forbidden' then raise; end if; end;
end $$;

-- Suporte e Somente leitura: veem, não mudam
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000f1003'; set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000f1003","aal":"aal2"}';
do $$ begin
  perform master_overview(); if master_tenant_get('00000000-0000-0000-0000-00000000f0a1')->'owners' is null then raise exception 'FALHA: Suporte deveria ver os donos'; end if;
  begin perform master_tenant_set_status('00000000-0000-0000-0000-00000000f0a1','active','suporte tentando'); raise exception 'FALHA: Suporte mudou status'; exception when raise_exception then if sqlerrm <> 'forbidden' then raise; end if; end;
  begin perform master_module_set('00000000-0000-0000-0000-00000000f0a1','loyalty',true,'suporte tentando'); raise exception 'FALHA: Suporte mudou módulo'; exception when raise_exception then if sqlerrm <> 'forbidden' then raise; end if; end;
end $$;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000f1005'; set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000f1005","aal":"aal2"}';
do $$ begin
  perform * from master_tenants_list();
  begin perform master_module_set('00000000-0000-0000-0000-00000000f0a1','loyalty',true,'leitura tentando'); raise exception 'FALHA: Somente leitura mudou módulo'; exception when raise_exception then if sqlerrm <> 'forbidden' then raise; end if; end;
end $$;

-- Financeiro: sem dados pessoais (e-mails dos donos e dos autores da auditoria)
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000f1004'; set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000f1004","aal":"aal2"}';
do $$ begin
  if master_tenant_get('00000000-0000-0000-0000-00000000f0a1')->'owners' <> 'null'::jsonb then raise exception 'FALHA: Financeiro viu e-mail do dono'; end if;
  if exists (select 1 from master_audit_list(null, 50, null) where actor is not null) then raise exception 'FALHA: Financeiro viu e-mail na auditoria'; end if;
end $$;

-- Administrador: usuários do Master
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000f1001'; set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000f1001","aal":"aal2"}';
do $$ begin
  if master_admin_set('ninguem@master.test','ops') <> 'not_found' then raise exception 'FALHA: e-mail inexistente'; end if;
  if master_admin_set('novo@master.test','xyz') <> 'invalid_role' then raise exception 'FALHA: papel inválido'; end if;
  if master_admin_set('NOVO@master.test','support') <> 'ok' then raise exception 'FALHA: não criou usuário do Master'; end if;
  if master_admin_set('adm@master.test','ops') <> 'self' then raise exception 'FALHA: administrador rebaixou a si mesmo'; end if;
  if master_admin_remove('00000000-0000-0000-0000-0000000f1001') <> 'self' then raise exception 'FALHA: removeu a si mesmo'; end if;
  if master_admin_remove('00000000-0000-0000-0000-0000000f1007') <> 'ok' then raise exception 'FALHA: não removeu'; end if;
  if (select count(*) from master_admins_list() where active) <> 5 then raise exception 'FALHA: lista de administradores'; end if;
  -- ninguém tira o último Administrador (um segundo tenta remover o primeiro, depois o primeiro tenta remover o segundo)
  if master_admin_set('adm2@master.test','admin') <> 'ok' then raise exception 'FALHA: segundo administrador'; end if;
end $$;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000f1008'; set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000f1008","aal":"aal2"}';
do $$ begin
  if master_admin_remove('00000000-0000-0000-0000-0000000f1001') <> 'ok' then raise exception 'FALHA: dois administradores, um sai'; end if;
  if master_admin_remove('00000000-0000-0000-0000-0000000f1008') <> 'self' then raise exception 'FALHA: auto-remoção do último'; end if;
end $$;
-- administrador removido não entra mais
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000f1001'; set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000f1001","aal":"aal2"}';
do $$ begin begin perform master_overview(); raise exception 'FALHA: administrador removido ainda entra'; exception when raise_exception then if sqlerrm <> 'not_master' then raise; end if; end; end $$;
reset role;
do $$ begin
  if (select count(*) from audit_logs where action = 'master_tenant_status' and actor_id is not null and detail ? 'before' and detail ? 'after' and detail ? 'reason') < 3 then raise exception 'FALHA: auditoria de status (quem, antes, depois, motivo)'; end if;
  if (select count(*) from audit_logs where action = 'master_module_set') < 1 then raise exception 'FALHA: auditoria de módulo'; end if;
  if (select count(*) from audit_logs where action in ('master_admin_set','master_admin_removed')) < 4 then raise exception 'FALHA: auditoria de administradores'; end if;
end $$;
rollback;
\echo MASTER: todos os testes passaram
