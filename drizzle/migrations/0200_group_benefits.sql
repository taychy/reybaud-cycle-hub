-- Beneficios colectivos. La carrera y el permiso de alumno son los de Beneficios.
-- Los cupones y los tokens existentes se pueden usar con o sin una convocatoria.
create schema if not exists private;
create table if not exists private.event_group_benefits (
  event_id uuid primary key references public.events(id) on delete cascade,
  status text not null default 'borrador' check (status in ('activo','borrador')),
  valid_from date not null,
  valid_until date not null check (valid_until >= valid_from),
  paid_per_block integer not null check (paid_per_block between 1 and 10000),
  spots_per_block integer not null check (spots_per_block between 1 and 100),
  staff_reserved integer not null check (staff_reserved between 0 and 10000),
  granted integer not null default 0 check (granted between 0 and 10000),
  draw_open boolean not null default false check (not draw_open or (status='activo' and granted>staff_reserved)),
  conditions text not null default '' check (length(conditions)<=1500),
  version integer not null default 1,
  updated_by uuid not null,
  updated_at timestamptz not null default now()
);
create table if not exists private.event_group_entries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references private.event_group_benefits(event_id) on delete cascade,
  alumno_id uuid not null references public.alumnos(id),
  unique (event_id, alumno_id),
  status text not null check (status in ('pendiente','validada','rechazada','sorteo')),
  distance text check (length(distance)<=60),
  reference text check (length(reference)<=80),
  consent_at timestamptz,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  version integer not null default 1,
  check ((status = 'sorteo' and consent_at is null and distance is null and reference is null)
      or (status <> 'sorteo' and consent_at is not null))
);
create index if not exists group_entries_alumno on private.event_group_entries(alumno_id);
alter table private.event_group_benefits enable row level security;
alter table private.event_group_entries enable row level security;
revoke all on private.event_group_benefits, private.event_group_entries from public, anon, authenticated;

-- Una única definición de vigencia para leer y aportar. Sin acceso directo al padrón.
create or replace function private.group_benefit_live(p_event_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select from private.event_group_benefits g join public.events e on e.id=g.event_id
    where g.event_id=p_event_id and g.status='activo'
      and (now() at time zone 'America/Argentina/Buenos_Aires')::date between g.valid_from and g.valid_until
      and e.type='carrera' and e.is_active and e.visible_to_students
      and e.estado_publicacion in ('proximamente','publicado','agotado','cerrado')
  )
$$;
revoke all on function private.group_benefit_live(uuid) from public, anon, authenticated;

-- Cada comando se serializa por carrera. La persona se resuelve siempre desde la sesión.
create or replace function public.student_group_benefit(p_event_id uuid, p_input jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_alumno uuid;
  v_action text := p_input->>'action';
  v_rules private.event_group_benefits%rowtype;
  v_old private.event_group_entries%rowtype;
  v_dist text := nullif(btrim(p_input->>'distance'),'');
  v_ref text := nullif(btrim(p_input->>'reference'),'');
begin
  if auth.uid() is null or public.student_benefits_access_reason() is distinct from 'ok' then
    raise exception 'Necesitás un perfil de alumno con beneficios vigentes.';
  end if;
  v_alumno := public.current_alumno_id();
  if v_alumno is null then raise exception 'No se encontró tu ficha.'; end if;
  select * into v_rules from private.event_group_benefits where event_id=p_event_id for update;
  if not found or not private.group_benefit_live(p_event_id) then
    raise exception 'La convocatoria no está disponible.';
  end if;
  select * into v_old from private.event_group_entries where event_id=p_event_id and alumno_id=v_alumno;
  if v_action='report' then
    if p_input->'consent' is distinct from 'true'::jsonb then raise exception 'Confirmá que podemos incluirte en el listado.'; end if;
    if length(v_dist)>60 or length(v_ref)>80 then raise exception 'Revisá la distancia o la referencia.'; end if;
    if v_old.status='pendiente' and v_old.distance is not distinct from v_dist and v_old.reference is not distinct from v_ref then return; end if;
    if v_old.id is null then
      insert into private.event_group_entries(event_id,alumno_id,status,distance,reference,consent_at)
        values (p_event_id,v_alumno,'pendiente',v_dist,v_ref,now());
    elsif v_old.status='rechazada' then
      update private.event_group_entries set status='pendiente',distance=v_dist,reference=v_ref,consent_at=now(),
        created_at=now(),reviewed_at=null,reviewed_by=null,version=version+1 where id=v_old.id;
    else
      raise exception 'Ya tenés una participación registrada en esta carrera.';
    end if;
  elsif v_action='withdraw' and v_old.status in ('pendiente','rechazada') then
    delete from private.event_group_entries where id=v_old.id;
  elsif v_action='draw' and v_rules.draw_open and v_rules.granted>v_rules.staff_reserved then
    if v_old.status='sorteo' then return; end if;
    if v_old.id is not null then raise exception 'Ya informaste una inscripción para esta carrera.'; end if;
    insert into private.event_group_entries(event_id,alumno_id,status) values (p_event_id,v_alumno,'sorteo');
  elsif v_action='leave_draw' and v_old.status='sorteo' and v_rules.draw_open then
    delete from private.event_group_entries where id=v_old.id;
  else
    raise exception 'Esa acción ya no está disponible. Actualizá la pantalla.';
  end if;
end;
$$;
revoke all on function public.student_group_benefit(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.student_group_benefit(uuid,jsonb) to authenticated;

-- Panel y reporte solo para Administración. Control de versión para no pisar otra revisión.
create or replace function public.admin_group_benefit(p_event_id uuid, p_input jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_action text := p_input->>'action';
  r jsonb := p_input->'rules';
  g private.event_group_benefits%rowtype;
  v_title text;
  v_date date;
  v_n integer;
  v_entries jsonb;
begin
  if v_uid is null or public.has_role(v_uid,'admin'::public.app_role) is not true then
    raise exception 'Solo Administración puede gestionar los beneficios.';
  end if;
  select e.title,e.date into v_title,v_date from public.events e where e.id=p_event_id and e.type='carrera';
  if not found then raise exception 'Elegí una carrera guardada.'; end if;
  if p_input is not null then
    select * into g from private.event_group_benefits where event_id=p_event_id for update;
    if v_action='save' then
      if (r->>'version')::integer is distinct from coalesce(g.version,0) then
        raise exception 'Las reglas cambiaron. Volvé a cargar la carrera.';
      end if;
      if g.event_id is null then
        insert into private.event_group_benefits(event_id,status,valid_from,valid_until,paid_per_block,spots_per_block,
          staff_reserved,granted,draw_open,conditions,updated_by)
        values(p_event_id,r->>'status',(r->>'valid_from')::date,(r->>'valid_until')::date,(r->>'paid_per_block')::integer,
          (r->>'spots_per_block')::integer,(r->>'staff_reserved')::integer,(r->>'granted')::integer,
          (r->>'draw_open')::boolean,btrim(coalesce(r->>'conditions','')),v_uid) returning * into g;
      else
        update private.event_group_benefits set status=r->>'status',valid_from=(r->>'valid_from')::date,
          valid_until=(r->>'valid_until')::date,paid_per_block=(r->>'paid_per_block')::integer,
          spots_per_block=(r->>'spots_per_block')::integer,staff_reserved=(r->>'staff_reserved')::integer,
          granted=(r->>'granted')::integer,draw_open=(r->>'draw_open')::boolean,
          conditions=btrim(coalesce(r->>'conditions','')),updated_by=v_uid,updated_at=now(),version=version+1
          where event_id=p_event_id returning * into g;
      end if;
    elsif v_action='review' and p_input->>'status' in ('pendiente','validada','rechazada') then
      update private.event_group_entries set status=p_input->>'status',reviewed_at=now(),reviewed_by=v_uid,version=version+1
        where event_id=p_event_id and id=(p_input->>'id')::uuid and version=(p_input->>'version')::integer and status<>'sorteo';
      if not found then raise exception 'El aviso cambió. Actualizá el listado.'; end if;
    else
      raise exception 'Revisá la acción solicitada.';
    end if;
    select count(*) into v_n from private.event_group_entries where event_id=p_event_id and status='validada';
    if g.granted > (v_n / g.paid_per_block) * g.spots_per_block then
      raise exception 'Los cupos confirmados superan los generados por las inscripciones validadas.';
    end if;
  else
    select * into g from private.event_group_benefits where event_id=p_event_id;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id',x.id,'nombre',a.nombre,'apellido',coalesce(a.apellido,''),
      'email',case when x.consent_at is not null then a.email end,
      'status',x.status,'distance',x.distance,'reference',x.reference,
      'created_at',x.created_at,'version',x.version
    ) order by x.created_at,x.id),'[]'::jsonb) into v_entries
    from private.event_group_entries x join public.alumnos a on a.id=x.alumno_id where x.event_id=p_event_id;
  return jsonb_build_object('event_title',v_title,'event_date',v_date,
    'rules',case when g.event_id is not null then to_jsonb(g)-'event_id'-'updated_by'-'updated_at' end,
    'entries',v_entries);
end;
$$;
revoke all on function public.admin_group_benefit(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.admin_group_benefit(uuid,jsonb) to authenticated;

-- Una sola tarjeta por carrera. Ni las reglas vencidas ni un cupón inactivo se filtran por el otro beneficio.
create or replace function public.get_my_event_benefits(p_event_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_reason text := public.student_benefits_access_reason();
  v_alumno uuid;
  v_items jsonb;
begin
  if auth.uid() is null or v_reason is null or v_reason not in ('ok','admin') then
    return jsonb_build_object('access', false, 'reason', v_reason, 'benefits', '[]'::jsonb);
  end if;
  if v_reason='ok' then v_alumno := public.current_alumno_id(); end if;
  with coupons as (
    select b.* from public.event_benefits b where (p_event_id is null or p_event_id=b.event_id)
      and public._event_benefit_is_live(b.id)
      and (b.access_mode='token_alumno' or exists(select from public.event_benefit_codes c where c.benefit_id=b.id))
  ), groups_live as (
    select g.* from private.event_group_benefits g where (p_event_id is null or p_event_id=g.event_id)
      and private.group_benefit_live(g.event_id)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',coalesce(b.id,g.event_id),'event_id',e.id,'event_title',e.title,'event_date',e.date,'event_end_date',e.end_date,
    'event_location',e.location,'event_image_url',e.image_url,'discount_label',coalesce(b.discount_label,'Beneficio en equipo'),
    'conditions',b.conditions,'valid_from',coalesce(b.valid_from,g.valid_from),'valid_until',coalesce(b.valid_until,g.valid_until),
    'access_mode',coalesce(b.access_mode,'grupo'),
    'registration_url',public._event_benefit_registration_url(b.registration_url_override,e.metadata),
    'codes',case when b.access_mode='codigo' then
       (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'distance_label',c.distance_label,'code',c.code)
          order by c.position,c.created_at),'[]'::jsonb) from public.event_benefit_codes c where c.benefit_id=b.id)
       else '[]'::jsonb end,
    'group',case when g.event_id is not null then
      jsonb_build_object(
        'event_id',g.event_id,'status',g.status,'valid_from',g.valid_from,'valid_until',g.valid_until,
        'paid_per_block',g.paid_per_block,'spots_per_block',g.spots_per_block,'staff_reserved',g.staff_reserved,
        'granted',g.granted,'draw_open',g.draw_open,'conditions',g.conditions,'version',g.version,
        'reported',counts.reported,'validated',counts.validated,
        'my_status',mine.status,'my_distance',mine.distance,'my_reference',mine.reference,
        'can_participate',v_alumno is not null)
      end
    ) order by coalesce(b.valid_until,g.valid_until),e.date,e.title),'[]'::jsonb)
    into v_items
    from coupons b full join groups_live g on g.event_id=b.event_id
    join public.events e on e.id=coalesce(b.event_id,g.event_id)
    left join private.event_group_entries mine on mine.event_id=g.event_id and mine.alumno_id=v_alumno
    left join lateral (
      select count(*) as reported,count(*) filter(where x.status='validada') as validated
      from private.event_group_entries x where x.event_id=g.event_id and x.status in ('pendiente','validada')
    ) counts on true;
  return jsonb_build_object('access',true,'reason',v_reason,'benefits',v_items);
end;
$$;
revoke all on function public.get_my_event_benefits(uuid) from public, anon;
grant execute on function public.get_my_event_benefits(uuid) to authenticated;
notify pgrst, 'reload schema';
