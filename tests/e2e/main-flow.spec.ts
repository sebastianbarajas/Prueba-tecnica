import { expect, test } from '@playwright/test';

const FOLIO_LINE = /^Folio: ([ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8})$/;

function tomorrowLocal(): string {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const month = String(next.getMonth() + 1).padStart(2, '0');
  const day = String(next.getDate()).padStart(2, '0');
  return `${next.getFullYear()}-${month}-${day}`;
}

function folioFrom(line: string): string {
  const match = line.match(FOLIO_LINE);
  const folio = match?.[1];
  if (folio === undefined) {
    throw new Error(`Folio was not shown: ${line}`);
  }
  return folio;
}

test('RF-1/RF-12/RF-32/RF-37/RF-38/RF-41/RF-43: busca un viaje, compra, ve el folio y lo consulta', async ({
  page,
}) => {
  const passenger = 'Ana E2e';
  const contact = 'Contacto E2e';

  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Buscar viajes' }),
  ).toBeVisible();
  await page.locator('select[name="origin"]').selectOption('Mérida');
  const destination = page.locator('select[name="destination"]');
  await expect(destination).toBeEnabled();
  await destination.selectOption('Cancún');
  await page.locator('input[name="date"]').fill(tomorrowLocal());
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Resultados' })).toBeVisible();
  const availableTrip = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: 'Comprar' }) })
    .filter({ hasNotText: 'Agotado' })
    .first();
  await expect(availableTrip).toContainText('Mérida → Cancún');
  await availableTrip.getByRole('link', { name: 'Comprar' }).click();

  await expect(
    page.getByRole('heading', { name: 'Comprar boletos' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Agregar un boleto de General' })
    .click();
  await page.getByLabel('Pasajero 1 (General)').fill(passenger);
  await page.locator('input[name="contactName"]').fill(contact);
  await page.locator('input[name="contactEmail"]').fill('e2e.flow@example.com');
  await page.getByRole('button', { name: 'Enviar compra' }).click();

  await expect(
    page.getByRole('heading', { name: 'Compra confirmada' }),
  ).toBeVisible();
  const folioLine = page.getByText(FOLIO_LINE);
  await expect(folioLine).toBeVisible();
  const folio = folioFrom(await folioLine.innerText());
  await expect(page).toHaveURL(new RegExp(`/purchases/${folio}$`));
  await expect(page.getByRole('heading', { name: 'Boletos' })).toBeVisible();
  await expect(page.getByText('General · ANA E2E')).toBeVisible();

  await page.getByRole('link', { name: 'Consultar otro folio' }).click();
  await expect(
    page.getByRole('heading', { name: 'Consulta por folio' }),
  ).toBeVisible();
  await page.locator('#purchase-folio').fill(folio);
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();

  await expect(
    page.getByRole('heading', { name: 'Compra confirmada' }),
  ).toBeVisible();
  await expect(page.getByText(`Folio: ${folio}`)).toBeVisible();
  await expect(page.getByText('Confirmada', { exact: true })).toBeVisible();
  await expect(page.getByText('Mérida → Cancún')).toBeVisible();
  await expect(page.getByText('CONTACTO E2E')).toBeVisible();
  await expect(page.getByText('General · ANA E2E')).toBeVisible();
});
