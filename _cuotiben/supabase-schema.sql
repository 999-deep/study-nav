-- ============================================================
-- 我的学习导航 · 云同步建表脚本（Supabase SQL Editor 里整段执行一次）
-- 作用：
--   1) study_kv    保存每个账号的全部学习记录（按 localStorage 键存原始字符串）
--   2) study_state 每个账号一行「版本号」，只用于 Realtime 通知（很小，避免大内容走实时通道）
--   3) 触发器：写完 study_kv 自动分配递增 rev，并更新 study_state，触发实时通知
--   4) RLS：每个登录用户只能读写自己的记录
-- ============================================================

create sequence if not exists public.study_rev_seq;

create table if not exists public.study_kv (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  key        text        not null,
  value      text,
  updated_at timestamptz not null default now(),
  device     text,
  rev        bigint      not null default 0,
  primary key (user_id, key)
);

create table if not exists public.study_state (
  user_id    uuid        primary key references auth.users(id) on delete cascade,
  rev        bigint      not null default 0,
  updated_at timestamptz not null default now()
);

-- ---------- 权限 ----------
alter table public.study_kv    enable row level security;
alter table public.study_state enable row level security;

revoke all on public.study_kv    from anon;
revoke all on public.study_state from anon;
grant select, insert, update, delete on public.study_kv    to authenticated;
grant select on public.study_state to authenticated;

drop policy if exists study_kv_own on public.study_kv;
create policy study_kv_own on public.study_kv
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists study_state_own on public.study_state;
create policy study_state_own on public.study_state
  for select to authenticated
  using (auth.uid() = user_id);

-- ---------- 写入触发器：分配 rev + 更新信号表 ----------
create or replace function public.study_kv_touch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r bigint;
begin
  r := nextval('public.study_rev_seq');
  new.rev := r;
  new.updated_at := now();
  insert into public.study_state(user_id, rev, updated_at)
  values (new.user_id, r, now())
  on conflict (user_id) do update
    set rev = greatest(public.study_state.rev, excluded.rev),
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists study_kv_touch_trg on public.study_kv;
create trigger study_kv_touch_trg
  before insert or update on public.study_kv
  for each row execute function public.study_kv_touch();

-- ---------- 把信号表加入 Realtime 发布（重复执行不报错） ----------
do $$
begin
  alter publication supabase_realtime add table public.study_state;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- 刷新 PostgREST 结构缓存
notify pgrst, 'reload schema';