-- Anonymous (demo) sessions may not upload documents (DECISIONS.md D27).
--
-- Demo visitors are anonymous users and keep full access to their own demo
-- rows: that is the demo. Uploads are the exception. They are the one place a
-- throwaway session can put real bytes into storage (up to 10 MB a file), and
-- they invite people to put real payslips into an account that is deleted
-- after 24 hours. The demo's sample payslip is written by the server with the
-- service role, which these policies don't apply to.
--
-- Reading and deleting their own documents stays open to demo users.

drop policy if exists documents_insert_own on public.documents;
create policy documents_insert_own on public.documents
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists documents_objects_insert_own on storage.objects;
create policy documents_objects_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );
