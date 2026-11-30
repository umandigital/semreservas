-- Dá o papel de Administrador do Master a uma conta que JÁ entrou no sistema uma vez (login). Troque o e-mail e rode no SQL Editor do Supabase.
-- Depois disso, a própria pessoa configura o aplicativo autenticador (MFA) no primeiro acesso a /#/master.
insert into platform_admins (user_id, role, active)
select id, 'admin', true from auth.users where lower(email) = lower('luciano@semreservas.com.br')
on conflict (user_id) do update set role = 'admin', active = true;
select user_id, role, active from platform_admins where user_id in (select id from auth.users where lower(email) = lower('luciano@semreservas.com.br'));
