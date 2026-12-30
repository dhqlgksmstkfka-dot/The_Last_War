-- 아이디/비밀번호 가입: 닉네임 중복 금지, 가입 시도 제한

alter table public.profiles add constraint profiles_display_name_clean check (
  display_name = btrim(display_name) and char_length(display_name) >= 2 and display_name !~ '[[:cntrl:]]'
);
create unique index profiles_display_name_key on public.profiles (lower(display_name))
  where display_name <> '플레이어';

-- 가입 함수가 만든 계정만 닉네임을 바꿀 수 있다
drop policy profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (select auth.jwt() -> 'app_metadata' ->> 'account') = 'username')
  with check (id = (select auth.uid()));

create table private.signup_attempts (
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index signup_attempts_created_idx on private.signup_attempts (created_at);
alter table private.signup_attempts enable row level security;

-- IP당 1시간 5회, 전체 1시간 100회
create function public.register_signup_attempt(p_ip_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('signup_attempts'));
  delete from private.signup_attempts where created_at < now() - interval '1 hour';
  if (select count(*) from private.signup_attempts where ip_hash = p_ip_hash) >= 5
     or (select count(*) from private.signup_attempts) >= 100 then
    return false;
  end if;
  insert into private.signup_attempts (ip_hash) values (p_ip_hash);
  return true;
end;
$$;
revoke all on function public.register_signup_attempt(text) from public, anon, authenticated;
grant execute on function public.register_signup_attempt(text) to service_role;
