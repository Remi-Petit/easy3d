/** Élément retenu par la sélection multiple : tout ce qu'il faut pour agir. */
export interface SelectionItem {
  /** Chemin relatif à la racine (`Maison/Toit`, `Maison/piece.stl`). */
  rel: string
  /** Nom affiché (dernier segment). */
  label: string
  /** Nature de l'élément — la suppression l'annonce avant de confirmer. */
  kind: 'file' | 'folder'
  /** Nombre de fichiers emportés (dossier) : annoncé avant de supprimer. */
  count?: number
}

/**
 * Sélection multiple des cartes du catalogue (fichiers et dossiers).
 *
 * L'état est **partagé** (`useState`) : la barre d'outils du layout, la barre
 * d'actions de sélection et chaque carte doivent voir la même sélection.
 *
 * Deux temps : `active` (mode sélection, les cases à cocher apparaissent sur
 * les cartes et un clic sélectionne au lieu d'ouvrir), puis `selected` (les
 * éléments retenus, sur lesquels les actions — déplacer, supprimer — portent).
 */
export function useSelection() {
  /** Mode sélection : les cartes proposent une case à cocher et ne naviguent plus. */
  const active = useState<boolean>('selection:active', () => false)
  /** Éléments sélectionnés (fichiers et dossiers mêlés). */
  const selected = useState<SelectionItem[]>('selection:selected', () => [])

  const count = computed(() => selected.value.length)
  /** Chemins relatifs sélectionnés (pour le déplacement). */
  const rels = computed(() => selected.value.map((item) => item.rel))

  /** `true` si cet élément fait partie de la sélection. */
  function isSelecting(rel: string): boolean {
    return selected.value.some((item) => item.rel === rel)
  }

  /** Entre en mode sélection, avec une sélection vide. */
  function start() {
    active.value = true
    selected.value = []
  }

  /** Quitte le mode sélection et vide la sélection. */
  function stop() {
    active.value = false
    selected.value = []
  }

  /** Ajoute ou retire un élément de la sélection. */
  function toggle(item: SelectionItem) {
    selected.value = selected.value.some((entry) => entry.rel === item.rel)
      ? selected.value.filter((entry) => entry.rel !== item.rel)
      : [...selected.value, item]
  }

  /** Vide la sélection sans quitter le mode sélection. */
  function clear() {
    selected.value = []
  }

  return { active, selected, count, rels, isSelecting, start, stop, toggle, clear }
}
