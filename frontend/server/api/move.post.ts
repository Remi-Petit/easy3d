// Proxy d'écriture vers le backend Rust : POST /move {path, folder}
//
// Déplacer range un fichier ou un dossier dans un autre dossier du catalogue
// (`folder` vide = racine). Le nom ne change pas. Le backend fait suivre la note
// (`/.easy3d-notes`) et l'aperçu (`/.easy3d-thumbs`), puis rediffuse le catalogue
// sur le WebSocket — l'interface se met donc à jour sans rechargement, y compris
// là où le watcher ne verrait rien de l'opération (partage de fichiers
// virtualisé, sous Docker Desktop).
//
// Les refus du backend (« existe déjà », « impossible de déplacer… »…) sont
// écrits pour l'utilisateur : ils remontent tels quels.
export default defineEventHandler(async (event) => {
  const body = await readBody<{ path?: string; folder?: string }>(event)
  const path = body?.path
  const folder = body?.folder ?? ''

  if (typeof path !== 'string' || !path || typeof folder !== 'string') {
    throw createError({ statusCode: 400, message: 'Paramètres path et folder requis' })
  }

  const config = useRuntimeConfig(event)
  const base: string = config.hpccatApiBase

  try {
    const res = await fetch(`${base}/move`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...backendHeaders(event) },
      body: JSON.stringify({ path, folder }),
    })

    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).trim()
      throw createError({
        statusCode: res.status,
        message: detail || `Backend a répondu ${res.status}`,
      })
    }

    return await res.json().catch(() => ({}))
  } catch (err: any) {
    // Une erreur déjà construite (refus du backend) passe telle quelle.
    if (err?.statusCode) throw err

    throw createError({
      statusCode: 502,
      message: `Backend indisponible (${base}).`,
      data: { cause: err?.message ?? String(err) },
    })
  }
})
