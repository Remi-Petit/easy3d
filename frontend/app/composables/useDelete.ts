/** Élément visé par une suppression : un fichier ou un dossier du catalogue. */
export interface DeleteTarget {
  /** Chemin relatif à la racine (`Maison/Toit`, `Maison/piece.stl`). */
  rel: string
  /** Nom affiché (dernier segment). */
  label: string
  /** Nature de l'élément — décide de la phrase d'avertissement. */
  kind: 'file' | 'folder'
  /** Nombre de fichiers emportés (dossier) : annoncé avant de confirmer. */
  count?: number
}

/** Durée d'affichage de la confirmation (le temps de la lire). */
const DONE_MS = 4000

/**
 * Suppression d'un ou plusieurs éléments, en **état partagé**.
 *
 * Comme le renommage : la fenêtre est montée une seule fois (dans le layout) et
 * chaque carte l'ouvre avec sa cible (`start`), ou la barre de sélection avec
 * plusieurs (`startMany`). Rien n'est rafraîchi ici, le backend rediffuse la
 * liste complète après chaque suppression.
 */
export function useDelete() {
  const { t } = useI18n()
  const toast = useToast()
  const route = useRoute()
  const { stop: stopSelection } = useSelection()

  /** Cibles en attente de confirmation : vide = fenêtre fermée. */
  const targets = useState<DeleteTarget[]>('delete:targets', () => [])
  /** Suppression en cours (les boutons se désactivent). */
  const pending = useState<boolean>('delete:pending', () => false)
  /** Message d'erreur du backend, affiché dans la fenêtre. */
  const error = useState<string | null>('delete:error', () => null)

  /** Première cible (la fenêtre à une seule cible garde son affichage d'origine). */
  const target = computed(() => targets.value[0] ?? null)

  /** Ouverture, telle que `UModal` l'attend (`v-model:open`). */
  const open = computed({
    get: () => targets.value.length > 0,
    set: (value: boolean) => {
      if (!value) close()
    },
  })

  function start(next: DeleteTarget) {
    error.value = null
    targets.value = [next]
  }

  /** Ouvre la confirmation sur plusieurs éléments (sélection multiple). */
  function startMany(next: DeleteTarget[]) {
    if (!next.length) return
    error.value = null
    targets.value = [...next]
  }

  function close() {
    targets.value = []
    error.value = null
  }

  /**
   * Quitte la page courante si elle désignait ce qui vient d'être supprimé.
   *
   * Supprimer le dossier que l'on regarde (ou un de ses ancêtres) laisserait la
   * page sur « dossier introuvable » : on remonte chez le parent, là où il reste
   * des choses à voir. Idem pour la page d'un fichier supprimé.
   */
  async function leaveGonePage(rel: string) {
    const path = decodeURIComponent(route.path)
    const under = (prefix: string) => {
      const current = path.slice(prefix.length)
      return current === rel || current.startsWith(`${rel}/`)
    }
    const isFile = path.startsWith('/files/')
    const isFolder = path.startsWith('/folders/')
    if (!(isFile && under('/files/')) && !(isFolder && under('/folders/'))) return

    const parent = parentOf(rel)
    await navigateTo(parent ? folderHref(parent) : '/')
  }

  async function submit() {
    const items = targets.value
    if (!items.length || pending.value) return

    pending.value = true
    error.value = null
    const done: DeleteTarget[] = []
    const failures: string[] = []

    for (const item of items) {
      try {
        await $fetch('/api/delete', { method: 'POST', body: { path: item.rel } })
        done.push(item)
      } catch (err: any) {
        const message = err?.data?.message || err?.message || t('delete.failed')
        failures.push(items.length > 1 ? `${item.label} : ${message}` : message)
      }
    }

    pending.value = false

    if (done.length) {
      toast.add({
        title:
          done.length === 1
            ? t('delete.done', { name: done[0]!.label })
            : t('selection.doneMany', { count: done.length }),
        color: 'success',
        icon: 'i-lucide-trash-2',
        duration: DONE_MS,
      })
      // Une sélection multiple a purgé ce qui est parti : on sort du mode.
      stopSelection()
    }

    if (failures.length) {
      // Les éléments partis ne sont pas reproposés : la fenêtre reste ouverte
      // sur les seuls refus, avec leur message.
      targets.value = items.filter((item) => !done.some((entry) => entry.rel === item.rel))
      error.value = failures.join(' • ')
      for (const item of done) await leaveGonePage(item.rel)
      return
    }

    close()
    // Après la fermeture : la page peut avoir disparu avec un élément supprimé.
    for (const item of done) await leaveGonePage(item.rel)
  }

  return { target, targets, open, pending, error, start, startMany, close, submit }
}
