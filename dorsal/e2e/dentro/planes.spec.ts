import { expect, join, person, plan, sql, test } from './gente';

const when = (id: string) =>
  sql(`select to_char(starts_at at time zone 'Europe/Madrid', 'HH24:MI') from plans where id = '${id}'`);

test.describe('un plan que cambia', () => {
  test('mover la hora lo dice en el chat, y cuenta como sin leer', async ({ as }) => {
    const [host, guest] = await Promise.all([person('Hector'), person('Aitor')]);
    const id = plan(host);
    await join(guest, id);

    const edit = await as(host, `/planes/${id}/editar`);
    await expect(edit.getByText('Ya hay gente apuntada. Si cambias')).toBeVisible();
    await edit.getByLabel('Hora').fill('07:15');
    await edit.getByRole('button', { name: 'Guardar los cambios' }).click();
    await expect(edit).toHaveURL(new RegExp(`/planes/${id}$`));
    expect(when(id)).toBe('07:15');

    const mine = await as(guest, '/mis-planes');
    await mine.getByRole('link', { name: '1 mensaje sin leer' }).click();
    await expect(mine.getByText(/He cambiado el plan\. Ahora es el .* a las 07:15 en /)).toBeVisible();
  });

  test('guardar sin moverlo no dice nada', async ({ as }) => {
    const [host, guest] = await Promise.all([person('Hilda'), person('Ariel')]);
    const id = plan(host);
    await join(guest, id);
    const edit = await as(host, `/planes/${id}/editar`);
    await edit.getByLabel('Algo que deban saber').fill('Traed agua');
    await edit.getByRole('button', { name: 'Guardar los cambios' }).click();
    await expect(edit.getByText('Traed agua')).toBeVisible();
    expect(sql(`select count(*) from messages where plan_id = '${id}'`)).toBe('0');
  });

  test('más plazas suben a quien esperaba', async ({ as }) => {
    const [host, first, second, waiting] = await Promise.all(
      ['Hernán', 'Uno', 'Dos', 'Tres'].map((name) => person(name)),
    );
    const id = plan(host!, { capacity: 2 });
    await join(first!, id);
    await join(second!, id);
    expect(await join(waiting!, id)).toBe('waitlist');

    const edit = await as(host!, `/planes/${id}/editar`);
    await edit.getByLabel('¿Cuántas plazas?').fill('3');
    await edit.getByRole('button', { name: 'Guardar los cambios' }).click();
    await expect(edit).toHaveURL(new RegExp(`/planes/${id}$`));

    const page = await as(waiting!, `/planes/${id}`);
    await expect(page.getByText('Dentro', { exact: true })).toBeVisible();
  });
});

test.describe('un plan que se repite', () => {
  test('cancelar solo esta semana deja hecha la siguiente', async ({ as }) => {
    const host = await person('Berta');
    const id = plan(host, { weekly: true });
    const page = await as(host, `/planes/${id}`);
    await page.getByRole('button', { name: 'Cancelar el plan' }).click();
    await page.getByLabel('Motivo').fill('Lluvia');
    await page.getByRole('button', { name: 'Cancelar solo esta semana' }).click();
    await expect(page.getByText('Cancelado: Lluvia')).toBeVisible();

    const ahead = sql(`select id from plans where series_id = '${id}' and status = 'open'`);
    expect(ahead).not.toBe('');
    expect(when(ahead)).toBe(when(id));
  });

  test('cancelar todas acaba con él', async ({ as }) => {
    const host = await person('Bruno');
    const id = plan(host, { weekly: true });
    const page = await as(host, `/planes/${id}`);
    await page.getByRole('button', { name: 'Cancelar el plan' }).click();
    await page.getByLabel('Motivo').fill('Lesión');
    await page.getByRole('button', { name: 'Cancelar todas las semanas' }).click();
    await expect(page.getByText('Cancelado: Lesión')).toBeVisible();
    await page.goto('/mis-planes');
    expect(sql(`select count(*) from plans where host_id = '${host.id}' and status <> 'cancelled'`)).toBe('0');
  });
});

test.describe('un plan que ya ha pasado', () => {
  test('no se edita, ni se cancela, ni se deja, ni admite gente', async ({ as }) => {
    const [host, guest, late] = await Promise.all([person('Pablo'), person('Paula'), person('Tarde')]);
    const id = plan(host, { hours: -5 });
    sql(`insert into plan_participants (plan_id, user_id) values ('${id}', '${guest.id}')`);

    const hers = await as(host, `/planes/${id}`);
    await expect(hers.getByRole('link', { name: 'Repetir este plan' })).toBeVisible();
    for (const name of ['Editar el plan', 'Cancelar el plan']) {
      await expect(hers.getByText(name, { exact: true })).toHaveCount(0);
    }
    await hers.goto(`/planes/${id}/editar`);
    await expect(hers).toHaveURL(new RegExp(`/planes/${id}$`));

    for (const [who, gone] of [[guest, 'Salirme del plan'], [late, 'Me apunto']] as const) {
      const page = await as(who, `/planes/${id}`);
      await expect(page.getByText('Este plan ya ha pasado.')).toBeVisible();
      await expect(page.getByRole('button', { name: gone })).toHaveCount(0);
    }
  });
});

test('el plan se puede llevar al calendario', async ({ as }) => {
  const [host, guest, stranger] = await Promise.all([person('Carla'), person('Celia'), person('Ciro')]);
  const id = plan(host);
  await join(guest, id);
  const page = await as(guest, `/planes/${id}`);
  const href = await page.getByRole('link', { name: 'Añadir al calendario' }).getAttribute('href');
  const file = await page.request.get(href!);
  expect(file.headers()['content-type']).toContain('text/calendar');
  expect(await file.text()).toContain(`UID:${id}@dorsal`);

  // Not in it yet: the button to have is the other one.
  const other = await as(stranger, `/planes/${id}`);
  await expect(other.getByRole('button', { name: 'Me apunto' })).toBeVisible();
  await expect(other.getByRole('link', { name: 'Añadir al calendario' })).toHaveCount(0);
});
