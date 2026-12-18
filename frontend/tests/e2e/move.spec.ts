import { expect, test, type Page } from '@playwright/test'

/**
 * Déplacement et sélection multiple : glisser-déposer d'une carte sur une carte
 * dossier, dialogue « Déplacer », suppression multiple.
 *
 * Les sujets du test sont **fabriqués par le test** (dossier + fichiers via
 * l'API, comme les fenêtres d'ajout) et supprimés à la fin : le dossier de
 * modèles des e2e est partagé par les autres tests.
 */

const FOLDER = 'e2e-cible'
const A = 'e2e-deplace-a.txt'
const B = 'e2e-deplace-b.txt'

/** Chemin relatif des fichiers du test qui portent ce préfixe (racine incluse). */
async function relsWithPrefix(page: Page, prefix: string): Promise<string[]> {
  return page.evaluate(async (p) => {
    const models = await (await fetch('/api/models')).json()
    const files = [
      ...(models.files ?? []),
      ...Object.values(models.folders ?? {}).flatMap((folder: any) => folder.files ?? []),
    ]
    return files
      .map((file: any) => file.rel as string)
      .filter((rel: string) => rel.startsWith(p))
  }, prefix)
}

/** Crée le dossier et les fichiers du test (dans `folder` si fourni). */
async function createFixtures(page: Page, files: string[], folder = FOLDER) {
  await page.evaluate(
    async ({ folder, files }) => {
      if (folder) {
        await fetch('/api/folder', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ parent: '', name: folder }),
        })
      }
      for (const rel of files) {
        await fetch('/api/upload?path=' + encodeURIComponent(rel), {
          method: 'POST',
          body: 'e2e déplacement',
        })
      }
    },
    { folder, files },
  )
}

/** Supprime tout ce que le test a créé (sans échouer si c'est déjà parti). */
async function cleanupFixtures(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' }).catch(() => {})
  await page
    .evaluate(
      async ({ folder, files }) => {
        for (const rel of [folder, ...files]) {
          await fetch('/api/delete', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ path: rel }),
          }).catch(() => {})
        }
      },
      { folder: FOLDER, files: [A, B, `${FOLDER}/${A}`, `${FOLDER}/${B}`] },
    )
    .catch(() => {})
}

/**
 * Glisse la carte `fromText` sur la carte `toText` avec de vrais événements de
 * pointeur (glisser HTML5 natif) : le curseur avance par étapes, comme une main.
 */
async function dragCard(page: Page, fromText: string, toText: string) {
  const src = page.locator('.model-card', { hasText: fromText })
  const dst = page.locator('.model-card', { hasText: toText })
  const s = await src.boundingBox()
  const d = await dst.boundingBox()
  expect(s, `carte source « ${fromText} »`).not.toBeNull()
  expect(d, `carte cible « ${toText} »`).not.toBeNull()

  await page.mouse.move(s!.x + s!.width / 2, s!.y + s!.height / 2)
  await page.mouse.down()
  await page.mouse.move(s!.x + s!.width / 2 + 15, s!.y + s!.height / 2 + 5, { steps: 5 })
  await page.mouse.move(d!.x + d!.width / 2, d!.y + d!.height / 2, { steps: 15 })
  // La cible de dépôt s'allume pendant le survol.
  await expect(dst).toHaveClass(/model-card--drop/)
  await page.mouse.up()
}

test.afterEach(async ({ page }) => {
  await cleanupFixtures(page)
})

test('glisser une carte fichier sur une carte dossier', async ({ page }) => {
  // Les cartes dossiers (en haut) et les fichiers racine (en bas) doivent être
  // visibles ensemble pour un glisser à la souris.
  await page.setViewportSize({ width: 1400, height: 1600 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await createFixtures(page, [A])
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('.model-card', { hasText: A })).toBeVisible()

  await dragCard(page, A, FOLDER)

  // La liste se met à jour sans rechargement (rediffusion WebSocket).
  await expect.poll(() => relsWithPrefix(page, `${FOLDER}/`)).toContain(`${FOLDER}/${A}`)
  await expect(page.locator('.model-card', { hasText: A })).toHaveCount(0)
})

test('sélection multiple : déplacer par le dialogue', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await createFixtures(page, [A, B])
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('.model-card', { hasText: A })).toBeVisible()

  await page.locator('.select-toggle').click()
  await page.locator('.model-card', { hasText: A }).locator('.model-card__pick').click()
  await page.locator('.model-card', { hasText: B }).locator('.model-card__pick').click()
  await expect(page.locator('.selection-bar')).toContainText('Sélection : 2')

  await page.locator('.selection-bar__btn', { hasText: 'Déplacer' }).click()
  await page.waitForSelector('.move__folders')
  // La racine est grisée : les fichiers y sont déjà.
  await expect(page.locator('.move__folder', { hasText: 'Racine' })).toBeDisabled()
  await page.locator('.move__folder', { hasText: FOLDER }).click()
  await page.locator('.move__confirm').click()

  await expect.poll(() => relsWithPrefix(page, `${FOLDER}/`)).toEqual(
    expect.arrayContaining([`${FOLDER}/${A}`, `${FOLDER}/${B}`]),
  )
  // Une fois le déplacement fait, le mode sélection est refermé.
  await expect(page.locator('.selection-bar')).toHaveCount(0)
  await expect(page.locator('.select-toggle')).toContainText('Sélectionner')
})

test('sélection multiple : supprimer depuis un dossier', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await createFixtures(page, [`${FOLDER}/${A}`, `${FOLDER}/${B}`], '')
  await page.goto(`/folders/${FOLDER}`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.model-card', { hasText: A })).toBeVisible()

  await page.locator('.select-toggle').click()
  await page.locator('.model-card', { hasText: A }).locator('.model-card__pick').click()
  await page.locator('.model-card', { hasText: B }).locator('.model-card__pick').click()
  await page.locator('.selection-bar__btn', { hasText: 'Supprimer' }).click()

  await expect(page.locator('.confirm__warning')).toContainText('2 éléments sélectionnés')
  await page.locator('.confirm__confirm').click()

  await expect.poll(() => relsWithPrefix(page, `${FOLDER}/`)).toEqual([])
})
