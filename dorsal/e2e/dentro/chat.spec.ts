import { expect, join, person, plan, sql, test } from './gente';

/** Two people in the same thread, each on their own phone. */
async function thread(as: Parameters<Parameters<typeof test>[2]>[0]['as']) {
  const [host, guest] = await Promise.all([person('Hana'), person('Ana')]);
  const id = plan(host);
  await join(guest, id);
  const [hers, theirs] = await Promise.all([
    as(host, `/planes/${id}/chat`), as(guest, `/planes/${id}/chat`),
  ]);
  return { id, host, guest, hers, theirs };
}

test.describe('el chat, en directo', () => {
  test('un mensaje llega sin recargar, con el nombre de quien lo escribe', async ({ as }) => {
    const { hers, theirs } = await thread(as);
    await hers.getByLabel('Escribe al grupo').fill('Puerta norte');
    await hers.getByRole('button', { name: 'Enviar' }).click();
    const there = theirs.getByRole('listitem').filter({ hasText: 'Puerta norte' });
    await expect(there).toBeVisible();
    await expect(there).toContainText('Hana');
  });

  test('fijar se ve en las dos pantallas, y quitarlo también', async ({ as }) => {
    const { hers, theirs } = await thread(as);
    await hers.getByLabel('Escribe al grupo').fill('En la fuente');
    await hers.getByRole('button', { name: 'Enviar' }).click();
    await expect(theirs.getByText('En la fuente')).toBeVisible();

    await hers.getByRole('button', { name: 'Fijar mensaje' }).click();
    for (const page of [hers, theirs]) await expect(page.getByText('Fijado', { exact: true })).toBeVisible();
    await hers.getByRole('button', { name: 'Quitar el fijado' }).click();
    for (const page of [hers, theirs]) await expect(page.getByText('Fijado', { exact: true })).toHaveCount(0);
  });

  test('borrar un mensaje lo borra para todos', async ({ as }) => {
    const { hers, theirs } = await thread(as);
    await hers.getByLabel('Escribe al grupo').fill('Me he equivocado');
    await hers.getByRole('button', { name: 'Enviar' }).click();
    await expect(theirs.getByText('Me he equivocado')).toBeVisible();
    await hers.getByRole('button', { name: 'Borrar' }).click();
    for (const page of [hers, theirs]) await expect(page.getByText('Me he equivocado')).toHaveCount(0);
  });

  test('lo escrito mientras no había cobertura aparece al volver', async ({ as }) => {
    const { id, host, theirs } = await thread(as);
    await theirs.context().setOffline(true);
    sql(`insert into messages (plan_id, user_id, body) values ('${id}', '${host.id}', 'Cambio de sitio')`);
    await theirs.waitForTimeout(500);
    await expect(theirs.getByText('Cambio de sitio')).toHaveCount(0);
    await theirs.context().setOffline(false);
    await expect(theirs.getByText('Cambio de sitio')).toBeVisible();
  });

  test('solo se ofrece borrar mientras se puede', async ({ as }) => {
    const host = await person('Olga');
    const id = plan(host);
    sql(`insert into messages (plan_id, user_id, body, created_at) values
         ('${id}', '${host.id}', 'De hace un rato', now() - interval '6 minutes'),
         ('${id}', '${host.id}', 'De ahora', now())`);
    const page = await as(host, `/planes/${id}/chat`);
    await expect(page.getByRole('button', { name: 'Borrar' })).toHaveCount(1);
  });

  test('quien no está en el plan no encuentra el hilo', async ({ as }) => {
    const [host, stranger] = await Promise.all([person('Hugo'), person('Nadie')]);
    const page = await as(stranger, `/planes/${plan(host)}/chat`);
    await expect(page.getByRole('heading', { name: 'Esto no existe' })).toBeVisible();
    await expect(page.getByLabel('Escribe al grupo')).toHaveCount(0);
  });
});
