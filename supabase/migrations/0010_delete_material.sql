-- ============================================================
-- 0010_delete_material.sql
-- 第二幕 F14（票 06）：删除资料与词表来源。
-- materials 的 RLS 只开放 select，写入继续走 security definer 函数。
-- 词条级联依赖 0008 的 vocab_entries.source_material_id 外键
-- （references materials(id) on delete cascade），本函数只删 materials 行。
-- 计划任务表与资料表没有外键，删除资料不影响任务行。
-- 依赖：0007_materials.sql、0008_vocab_entries.sql。
-- 执行顺序：0007 → 0008 → 0009 → 0010。重复执行安全。
-- 回滚：见文件末尾注释。
-- ============================================================

create or replace function public.delete_material(
  p_user_id uuid,
  p_material_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted_id uuid;
begin
  if auth.uid() is null or p_user_id is null or auth.uid() <> p_user_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'unauthorized',
      'message', '请先登录后再删除资料',
      'reason', 'unauthorized'
    );
  end if;

  delete from public.materials
   where id = p_material_id
     and user_id = auth.uid()
  returning id into v_deleted_id;

  -- 不存在与非本人返回同一结果，不暴露其他账号的资料是否存在。
  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_input',
      'message', '资料不存在或已被删除',
      'reason', 'material_not_found'
    );
  end if;

  return jsonb_build_object('ok', true, 'material_id', v_deleted_id);
end;
$$;

comment on function public.delete_material(uuid, uuid)
  is '删除资料：校验登录与归属，词条由 0008 外键级联删除';

revoke all on function public.delete_material(uuid, uuid) from public, anon;
grant execute on function public.delete_material(uuid, uuid) to authenticated;

-- 回滚（在 SQL Editor 手动执行）：
--   drop function if exists public.delete_material(uuid, uuid);
