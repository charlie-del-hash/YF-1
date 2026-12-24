import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { expect, test as base, type FrameLocator, type Page } from '@playwright/test';

/**
 * The demo, walked the way somebody seeing Dorsal for the first time would.
 *
 * It is served under the policy of the page it is made for: no server to call,
 * nothing from other hosts but the two typefaces. One test puts it in a frame
 * with no storage as well, because that is how it is often opened.
 */
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const POLICY = [
  "default-src 'none'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com', 'img-src data: blob:', "connect-src 'self'",
].join('; ');
const framed = (width: number) =>
  `<iframe src="/" sandbox="allow-scripts allow-forms" style="width:${width}px;height:800px;border:0"></iframe>`;

const test = base.extend<{ enter: (name?: string) => Promise<void> }, { site: string }>({
  site: [
    async ({}, provide) => {
      const out = mkdtempSync(join(tmpdir(), 'dorsal-demo-'));
      execFileSync('node', ['demo/build.mjs', out]);
      const server: Server = createServer((request, response) => {
        const path = request.url === '/' ? '/index.html' : (request.url ?? '');
        if (path === '/favicon.ico') return response.writeHead(204).end();
        const width = Number(/^\/framed\/(\d+)$/.exec(path)?.[1]);
        if (width) return response.setHeader('content-type', TYPES['.html']!).end(framed(width));
        const file = join(out, path);
        if (!existsSync(file)) return response.writeHead(404).end();
        response.setHeader('content-type', TYPES[extname(file)] ?? 'text/plain');
        response.setHeader('content-security-policy', POLICY).end(readFileSync(file));
      });
      await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
      await provide(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      server.close();
    },
    { scope: 'worker' },
  ],
  page: async ({ page, site }, provide) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(String(error)));
    page.on('console', (message) => {
      // The typefaces need the network. The demo has fallbacks for them.
      const about = message.text() + message.location().url;
      if (message.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test(about)) problems.push(message.text());
    });
    await page.goto(site);
    await provide(page);
    expect(problems, 'the console was not clean').toEqual([]);
  },
  enter: async ({ page }, provide) => {
    await provide((name = 'Ramón') => walkIn(page, name));
  },
});

async function walkIn(page: Page | FrameLocator, name: string) {
  await page.getByLabel('Cómo te llamas').fill(name);
  await page.getByRole('button', { name: 'Entrar' }).click();
  // Exact: beside a wide screen there is a list whose first line says it too.
  await expect(page.getByRole('button', { name: 'Me apunto', exact: true })).toBeVisible();
}

/** From the list of things to try, on the phone's own menu. */
async function pick(page: Page, title: string) {
  await page.getByRole('button', { name: 'Qué probar' }).click();
  await page.getByRole('button', { name: title }).click();
}

test.describe('la demo', () => {
  test('apuntarse, que te escriban y que te contesten', async ({ page, enter }) => {
    await enter();
    await page.getByRole('button', { name: 'Me apunto', exact: true }).click();
    await expect(page.getByText('Te has apuntado')).toBeVisible();
    await page.getByRole('button', { name: /Marta ha escrito/ }).click({ timeout: 9_000 });
    await expect(page.getByText('¡Bien, Ramón! Quedamos en').last()).toBeVisible();

    await page.getByLabel('Escribe al grupo').fill('¿Hay fuente?');
    await page.getByRole('button', { name: 'Enviar' }).click();
    // The greeting, the question and somebody's answer.
    await expect(page.locator('#main').getByRole('listitem')).toHaveCount(3, { timeout: 8_000 });
  });

  test('lo último del chat no queda debajo del cuadro de escribir', async ({ page }) => {
    await pick(page, 'Escribe en el chat');
    const covered = async () => {
      const last = await page.locator('#main').getByRole('listitem').last().boundingBox();
      const box = await page.getByLabel('Escribe al grupo').boundingBox();
      return last!.y + last!.height - box!.y;
    };
    // On arriving at a thread longer than the phone, and after each new line.
    for (const line of ['', 'Voy en metro', 'Llego a las siete y media', 'Hasta luego']) {
      if (line) {
        await page.getByLabel('Escribe al grupo').fill(line);
        await page.getByRole('button', { name: 'Enviar' }).click();
        await expect(page.getByText(line)).toBeVisible();
      }
      await expect.poll(covered).toBeLessThanOrEqual(0);
    }
  });

  test('crear un plan, y que se apunte gente', async ({ page }) => {
    await pick(page, 'Crea tu propio plan');
    await page.getByLabel('Punto de encuentro').selectOption('debod');
    await page.getByRole('button', { name: 'Crear el plan' }).click();
    await expect(page.getByText('0 de 8')).toBeVisible();
    await page.getByRole('button', { name: /Lucía ha escrito/ }).click({ timeout: 9_000 });
    await page.getByRole('link', { name: 'Atrás' }).click();
    await expect(page.getByText(/[1-4] de 8/)).toBeVisible();
  });

  test('la lista de espera acaba en plaza', async ({ page }) => {
    await pick(page, 'Entra en lista de espera');
    await page.getByRole('button', { name: 'Completo', exact: true }).click();
    await expect(page.getByText('Estás en la lista de espera')).toBeVisible();
    await page.getByRole('button', { name: /Tienes plaza/ }).click({ timeout: 12_000 });
    await expect(page.getByText('Dentro', { exact: true })).toBeVisible();
  });

  test('cancelar una semana deja la siguiente', async ({ page }) => {
    await pick(page, 'Cancela una semana');
    await page.getByRole('button', { name: 'Cancelar el plan' }).click();
    await page.getByLabel('Motivo').fill('Lluvia');
    await page.getByRole('button', { name: 'Cancelar solo esta semana' }).click();
    await expect(page.getByText('Cancelado: Lluvia')).toBeVisible();
    await page.getByRole('navigation').getByRole('link', { name: 'Mis planes' }).click();
    await expect(page.getByText('Lo organizas tú')).toHaveCount(1);
  });

  test('un enlace compartido vuelve a su plan al entrar', async ({ page }) => {
    await pick(page, 'Mira un enlace compartido');
    await expect(page.getByText('Te han pasado este plan')).toBeVisible();
    await page.getByRole('link', { name: 'Apuntarme' }).click();
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('heading', { name: 'Punto de encuentro' })).toBeVisible();
  });

  test('darse de alta de verdad, y cambiarlo luego', async ({ page }) => {
    await pick(page, 'Date de alta desde cero');
    await page.getByRole('button', { name: 'Tenis' }).click();
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByRole('button', { name: '3,0–4,5' }).click();
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByLabel('Distrito').selectOption('Retiro');
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByLabel('Cómo te llamas').fill('Ramón');
    await page.getByLabel('Año de nacimiento').fill('1961');
    await page.getByRole('button', { name: 'Listo' }).click();
    await expect(page.getByRole('article')).toContainText('Tenis');

    await page.getByRole('link', { name: 'Mi dorsal' }).click();
    await page.getByRole('link', { name: 'Editar mi dorsal' }).click();
    await page.getByRole('button', { name: 'Yoga / pilates' }).click();
    await page.getByLabel('Nivel en Yoga').selectOption({ label: 'Principiante' });
    await page.getByRole('button', { name: 'Guardar los cambios' }).click();
    await expect(page.getByText('Principiante')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Editar mi dorsal' })).toBeVisible();
  });

  test('decir que fuiste, y salirse de un plan', async ({ page, enter }) => {
    await enter();
    await page.getByRole('link', { name: 'Mis planes' }).click();
    await page.getByRole('button', { name: 'Sí, fui' }).click();
    await page.getByRole('button', { name: 'Todo bien' }).click();
    await expect(page.getByText('¿Todo bien?')).toHaveCount(0);
    await page.getByRole('article').first().click();
    await page.getByRole('link', { name: 'Añadir al calendario' }).click();
    await expect(page.getByRole('status')).toContainText('En la app se abre el calendario');
    await page.getByRole('button', { name: 'Salirme del plan' }).click();
    await page.getByRole('button', { name: 'Salirme', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Próximos' })).toBeVisible();
  });

  // Narrow and wide are two layouts, and which one a frame gets is not up to us.
  for (const width of [390, 1100]) {
    test(`funciona en un marco de ${width} sin almacenamiento`, async ({ page, site }) => {
      await page.goto(`${site}/framed/${width}`);
      const frame = page.frameLocator('iframe');
      await walkIn(frame, 'Ramón');
      for (const [tab, heading] of [['Mis planes', 'Mis planes'], ['Crear plan', 'Crear un plan'], ['Mi dorsal', 'Ramón']] as const) {
        await frame.getByRole('navigation').getByRole('link', { name: tab }).click();
        await expect(frame.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      }
      await frame.getByRole('link', { name: 'Tu cuenta' }).click();
      await frame.getByRole('button', { name: 'Empezar de cero' }).click();
      await expect(frame.getByRole('button', { name: 'Entrar' })).toBeVisible();
    });
  }
});
