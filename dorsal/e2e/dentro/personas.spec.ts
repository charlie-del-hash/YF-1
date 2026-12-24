import { randomUUID } from 'node:crypto';
import { expect, join, linkMailedTo, person, plan, sql, test } from './gente';

test('de un enlace compartido se llega al plan, con cuenta nueva y todo', async ({ as }) => {
  const host = await person('Hugo');
  const id = plan(host);
  const page = await as(null, `/p/${id}`);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /Running · .+ · /);
  const image = await page.request.get(
    new URL((await page.locator('meta[property="og:image"]').getAttribute('content'))!).pathname,
  );
  expect(image.headers()['content-type']).toBe('image/png');

  await page.getByRole('link', { name: 'Apuntarme' }).click();
  const email = `${randomUUID()}@dorsal.test`;
  await page.getByLabel('Tu correo').fill(email);
  await page.getByRole('button', { name: 'Mandarme el enlace' }).click();
  await expect(page.getByText('Mírate el correo.')).toBeVisible();
  await page.goto(await linkMailedTo(email));

  await page.getByRole('button', { name: 'Running' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: '5:30–6:00 min/km' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByLabel('Distrito').selectOption('Centro');
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByLabel('Cómo te llamas').fill('Nueva');
  await page.getByLabel('Año de nacimiento').fill('1995');
  await page.getByRole('button', { name: 'Listo' }).click();

  await expect(page).toHaveURL(new RegExp(`/planes/${id}$`));
  await page.getByRole('button', { name: 'Me apunto' }).click();
  await expect(page.getByText('Dentro', { exact: true })).toBeVisible();
});

test('lo que se dijo al darse de alta se puede cambiar luego', async ({ as }) => {
  const who = await person('Zoe');
  const page = await as(who, '/mi-dorsal');
  await page.getByRole('link', { name: 'Editar mi dorsal' }).click();
  await page.getByLabel('Cómo te llamas').fill('Zoe M.');
  await page.getByLabel('Distrito').selectOption('Tetuán');
  await page.getByRole('button', { name: 'Pádel' }).click();

  // A new sport has no level until somebody chooses one.
  await page.getByRole('button', { name: 'Guardar los cambios' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Marca tu nivel' })).toBeVisible();
  await page.getByLabel('Nivel en Pádel').selectOption({ label: '3,5–4,0' });
  await page.getByRole('button', { name: 'Guardar los cambios' }).click();

  await expect(page).toHaveURL(/\/mi-dorsal$/);
  await expect(page.getByRole('heading', { name: 'Zoe M.' })).toBeVisible();
  await expect(page.getByText('Nivel 3,5–4,0')).toBeVisible();
  await expect(page.getByText(/Tetuán/)).toBeVisible();
  expect(sql(`select birth_year from profiles where id = '${who.id}'`)).toBe('1990');
});

test('borrar la cuenta borra también la cara', async ({ as }) => {
  const who = await person('Fin');
  const { error } = await who.api.storage
    .from('dorsales')
    .upload(`${who.id}/perfil`, Buffer.from('foto'), { contentType: 'image/png' });
  expect(error).toBeNull();
  const photos = () => sql(`select count(*) from storage.objects where name like '${who.id}/%'`);
  expect(photos()).toBe('1');

  const page = await as(who, '/mi-cuenta');
  await page.getByLabel('Escribe BORRAR para confirmar').fill('BORRAR');
  await page.getByRole('button', { name: 'Borrar mi cuenta' }).click();
  await expect(page).toHaveURL(/\/entrar/);
  expect(photos()).toBe('0');
  expect(sql(`select count(*) from auth.users where id = '${who.id}'`)).toBe('0');
});

test('cerrar sesión la cierra', async ({ as }) => {
  const page = await as(await person('Adiós'), '/mi-dorsal');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/entrar/);
  await page.goto('/mis-planes');
  await expect(page).toHaveURL(/\/entrar\?volver=%2Fmis-planes/);
});

test('quien modera no ve como suyos los reportes de los demás', async ({ as }) => {
  const [moderator, reporter, subject] = await Promise.all([
    person('Mod', { moderator: true }), person('Rita'), person('Xavi'),
  ]);
  await reporter.api.from('reports').insert({
    reporter_id: reporter.id, subject_user: subject.id, reason: 'acoso', detail: 'algo privado',
  });
  const own = await as(moderator, '/mi-cuenta');
  await expect(own.getByRole('heading', { name: 'Tu cuenta' })).toBeVisible();
  await expect(own.getByText('Lo que has reportado')).toHaveCount(0);
  await expect((await as(reporter, '/mi-cuenta')).getByText('Lo que has reportado')).toBeVisible();
});

// The walkthrough of decision 61 saw a hydration error here that nobody could
// reproduce. `as` fails on any console error; this visits every signed-in screen.
test('ninguna pantalla de dentro escribe errores en la consola', async ({ as }) => {
  const who = await person('Consola', { moderator: true });
  const id = plan(who);
  const page = await as(who, '/planes');
  for (const path of [
    '/planes/nuevo', `/planes/${id}`, `/planes/${id}/editar`, `/planes/${id}/chat`,
    '/mis-planes', '/mi-dorsal', '/mi-dorsal/editar', '/mi-cuenta', '/admin',
  ]) {
    await page.goto(path);
    await expect(page.locator('main').getByRole('heading').first()).toBeVisible();
    await expect(page.locator('nav [aria-current="page"]')).toHaveCount(1);
  }
});

test.describe('bloquear a alguien con quien compartes un plan', () => {
  for (const [who, isHost] of [['quien organiza', true], ['otra persona del plan', false]] as const) {
    test(`a ${who}: se ofrece salir, y sale gratis`, async ({ as }) => {
      const [host, me, other] = await Promise.all([person('Blas'), person('Yo'), person('Otra')]);
      // Three hours away, where leaving for any other reason is a falta.
      const id = plan(host, { hours: 3 });
      await join(me, id);
      await join(other, id);

      const page = await as(me, `/planes/${id}`);
      const name = isHost ? 'Blas' : 'Otra';
      await page.getByRole('button', { name: `Opciones · ${name}` }).click();
      await page.getByRole('button', { name: 'Bloquear' }).click();
      await page.getByRole('button', { name: 'Bloquear' }).click();

      // The step that matters: two people who cannot see each other are about
      // to be in the same park, and only one of them knows.
      await expect(page.getByText('Compartís un plan que aún no ha pasado.')).toBeVisible();
      await page.waitForTimeout(1_000);
      await page.getByRole('button', { name: 'Salirme de esos planes' }).click();
      await expect(page).toHaveURL(/\/mis-planes$/);

      expect(sql(`select status from plan_participants where plan_id = '${id}' and user_id = '${me.id}'`)).toBe('left');
      expect(sql(`select count(*) from reliability_events where user_id = '${me.id}'`)).toBe('0');
    });
  }
});
