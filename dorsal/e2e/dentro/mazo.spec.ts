import { expect, person, plan, sql, test, type Person } from './gente';
import type { SportKey } from '../../lib/database.types';

/** Somebody whose deck holds exactly these plans. One sport per test keeps it so. */
async function deck(sport: SportKey, cards = 1): Promise<{ who: Person; id: string }> {
  const [host, who] = await Promise.all([person('Dora', { sport }), person('Eva', { sport })]);
  const ids = Array.from({ length: cards }, (_, i) => plan(host, { sport, hours: 72 + i }));
  sql(`insert into swipes (user_id, plan_id, direction)
       select '${who.id}', id, 'left' from plans where sport = '${sport}' and id not in ('${ids.join("','")}')`);
  return { who, id: ids[0]! };
}

test.describe('las fichas', () => {
  test('apuntarse a la última lo confirma y lleva al chat', async ({ as }) => {
    const { who, id } = await deck('yoga');
    const page = await as(who, '/planes');
    await page.getByRole('button', { name: 'Me apunto' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Te has apuntado' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Abrir el chat' })).toHaveAttribute('href', `/planes/${id}/chat`);
    await expect(page.getByRole('heading', { name: 'Ya los has visto todos.' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Cambiar mis deportes' })).toBeVisible();
  });

  test('Enter abre el plan, como dice la ayuda', async ({ as }) => {
    const { who, id } = await deck('hyrox');
    const page = await as(who, '/planes');
    await page.getByRole('group', { name: 'Planes cerca de ti' }).press('Enter');
    await expect(page).toHaveURL(new RegExp(`/planes/${id}$`));
  });

  test('Paso se va por la izquierda', async ({ as }) => {
    const { who } = await deck('fuerza', 2);
    const page = await as(who, '/planes');
    const card = page.getByRole('article');
    await expect(card).toHaveCount(2);
    // Every x any card passes through while one of them leaves.
    await page.evaluate(() => {
      const seen: number[] = [];
      (window as unknown as { seen: number[] }).seen = seen;
      const tick = () => {
        for (const el of document.querySelectorAll('article')) seen.push(el.getBoundingClientRect().x);
        requestAnimationFrame(tick);
      };
      tick();
    });
    await page.getByRole('button', { name: 'Paso' }).click();
    await expect(card).toHaveCount(1);
    const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
    expect(Math.min(...seen)).toBeLessThan(-50);
    expect(Math.max(...seen)).toBeLessThan(60);
  });

  test('un filtro sin resultados dice que es el filtro, y deja quitarlo', async ({ as }) => {
    const { who } = await deck('natacion');
    const page = await as(who, '/planes?cuando=today&hora=noche&tercer=1&deporte=natacion');
    await expect(page.getByRole('heading', { name: 'Con estos filtros no hay nada.' })).toBeVisible();
    await page.locator('main').getByRole('link', { name: 'Quitar filtros' }).click();
    await expect(page.getByRole('article')).toBeVisible();
  });
});
