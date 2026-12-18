import { MOVE_MIME, encodeMovePayload, movableTo, parseMovePayload } from '~/utils/move'

/** Durée d'affichage d'une confirmation (le temps de la lire). */
const DONE_MS = 4000
/** Durée d'affichage d'un échec (détail à lire). */
const ERROR_MS = 8000

/**
 * Déplacement d'éléments dans le catalogue, en **état partagé**.
 *
 * Deux entrées vers le même geste : le glisser-déposer d'une carte sur une
 * carte dossier (voir `FileItem` / `FolderCard`) et le dialogue « Déplacer »
 * ouvert depuis la barre de sélection (voir `MoveDialog`). Les deux passent par
 * `moveMany`, qui envoie un `POST /api/move` par élément — séquentiellement,
 * comme l'envoi de fichiers — puis compte les réussites et les refus.
 *
 * Rien n'est rafraîchi ici : le backend rediffuse la liste complète après chaque
 * déplacement (notes et aperçus compris), donc les cartes se réordonnent
 * d'elles-mêmes.
 */
export function useMove() {
  const { t } = useI18n()
  const toast = useToast()
  const { can } = useAuth()
  const { stop: stopSelection } = useSelection()

  /** Chemins du glisser interne en cours (vide = aucun). */
  const dragging = useState<string[]>('move:dragging', () => [])
  /** Déplacement en cours (boutons et dépôts désactivés). */
  const pending = useState<boolean>('move:pending', () => false)
  /** Éléments visés par le dialogue ouvert : `null` = fermé. */
  const dialog = useState<string[] | null>('move:dialog', () => null)
  /**
   * Dossier d'arrivée choisi dans le dialogue (`''` = racine, `null` = aucun
   * choix encore : le dialogue s'ouvre sans destination cochée).
   */
  const destination = useState<string | null>('move:destination', () => null)
  /** Refus du backend, affiché dans le dialogue (qui reste ouvert). */
  const error = useState<string | null>('move:error', () => null)

  /** Ouverture du dialogue, telle que `UModal` l'attend (`v-model:open`). */
  const open = computed({
    get: () => dialog.value !== null,
    set: (value: boolean) => {
      if (!value) close()
    },
  })

  /** Déplacer demande le même droit que renommer (l'arborescence bouge). */
  const allowed = computed(() => can(PERM.modelRename))

  /** `true` si l'événement porte un glisser **interne** au catalogue. */
  function isInternalDrag(event: DragEvent): boolean {
    return Array.from(event.dataTransfer?.types ?? []).includes(MOVE_MIME)
  }

  /**
   * Démarre un glisser interne avec `paths`.
   *
   * Appelé avant le premier `await` (l'événement `dragstart`), comme pour
   * l'envoi : le `DataTransfer` n'est plus modifiable ensuite.
   */
  function startDrag(event: DragEvent, paths: string[]) {
    const data = event.dataTransfer
    if (!data || !paths.length) return
    data.effectAllowed = 'move'
    data.setData(MOVE_MIME, encodeMovePayload(paths))
    // Certains navigateurs n'amorcent le glisser que si des données texte sont
    // posées : ce libellé sert de contenu de repli, jamais relu pour un dépôt
    // interne (lequel exige `MOVE_MIME`).
    data.setData('text/plain', paths.join('\n'))
    dragging.value = paths
  }

  /** Fin du glisser (dépôt traité ou annulé). */
  function endDrag() {
    dragging.value = []
  }

  /** `true` si `paths` peut être déposé dans `folder`. */
  function canDropOn(paths: string[], folder: string): boolean {
    return movableTo(paths, folder).length > 0
  }

  /**
   * Déplace `paths` dans `folder` (vide = racine).
   *
   * Rend `true` si au moins un élément est parti. En cas de refus, le dialogue
   * reste ouvert avec le message ; quand rien n'a bougé, la sélection est
   * conservée pour pouvoir réessayer.
   */
  async function moveMany(paths: string[], folder: string): Promise<boolean> {
    if (pending.value) return false
    const targets = movableTo(paths, folder)
    if (!targets.length) {
      toast.add({
        title: t('move.nothing'),
        color: 'warning',
        icon: 'i-lucide-circle-alert',
        duration: DONE_MS,
      })
      return false
    }

    pending.value = true
    error.value = null
    const failures: string[] = []
    let done = 0

    for (const path of targets) {
      try {
        await $fetch('/api/move', { method: 'POST', body: { path, folder } })
        done += 1
      } catch (err: any) {
        const message: string =
          err?.data?.message || err?.data?.statusMessage || err?.message || t('move.failed')
        failures.push(`${basename(path)} : ${message}`)
      }
    }

    pending.value = false

    if (failures.length) {
      error.value = failures.join(' • ')
      toast.add({
        title: t('move.failed'),
        description: [...failures.slice(0, 3), failures.length > 3 ? '…' : '']
          .filter(Boolean)
          .join(' • '),
        color: 'error',
        icon: 'i-lucide-triangle-alert',
        duration: ERROR_MS,
      })
      // Un succès partiel a bien déplacé quelque chose : on referme et on vide
      // la sélection. Un échec total garde la sélection pour réessayer.
      if (done > 0) {
        dialog.value = null
        stopSelection()
        return true
      }
      return false
    }

    toast.add({
      title: t('move.done'),
      color: 'success',
      icon: 'i-lucide-check',
      duration: DONE_MS,
    })
    dialog.value = null
    stopSelection()
    return true
  }

  /** Traite un dépôt d'un glisser interne sur la cible `folder`. */
  async function dropOn(event: DragEvent, folder: string) {
    const raw = event.dataTransfer?.getData(MOVE_MIME) ?? ''
    const paths = parseMovePayload(raw)
    // Repli sur l'état partagé si le navigateur a occulté les données.
    const source = paths.length ? paths : dragging.value
    endDrag()
    if (!source.length) return
    await moveMany(source, folder)
  }

  /** Ouvre le dialogue « Déplacer » sur `paths`. */
  function startDialog(paths: string[]) {
    if (!paths.length) return
    error.value = null
    destination.value = null
    dialog.value = [...paths]
  }

  function close() {
    dialog.value = null
    error.value = null
  }

  /** Valide le dialogue : déplace la sélection vers la destination choisie. */
  async function submit() {
    if (!dialog.value || destination.value === null || pending.value) return
    await moveMany(dialog.value, destination.value)
  }

  return {
    allowed,
    dragging,
    pending,
    dialog,
    destination,
    error,
    open,
    isInternalDrag,
    startDrag,
    endDrag,
    canDropOn,
    moveMany,
    dropOn,
    startDialog,
    close,
    submit,
  }
}
