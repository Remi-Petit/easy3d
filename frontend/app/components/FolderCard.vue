<script setup lang="ts">
import type { DisplayMode, FileInfo, FolderInfo } from '~/composables/useModels'
import { useNow } from '~/composables/useNow'

const props = withDefaults(
  defineProps<{
    folder: FolderInfo
    displayMode?: DisplayMode
    to?: string | null
    /**
     * Chemin relatif du dossier dans le catalogue (`Maison/Toit`). Les
     * sous-dossiers d'une page n'ont que leur nom dans `folder.name` : c'est
     * l'appelant qui sait où ils sont rangés.
     */
    rel?: string | null
  }>(),
  { displayMode: '3d', to: null, rel: null },
)

/** Chemin relatif : le nom du dossier, sauf quand on connaît mieux. */
const folderRel = computed(() => props.rel ?? props.folder.name)

/**
 * Destination : l'accueil pointe le dossier de premier niveau ; la page d'un
 * dossier réutilise la même carte pour ses sous-dossiers (chemin complet).
 */
const href = computed(() => props.to ?? folderHref(props.folder.name))

const now = useNow()
/** Dernier changement du dossier (ajout, suppression, renommage…). */
const when = useTimeAgo(() => props.folder.modified)
const { hasPreview, viewerOf, showsViewer } = useFormats()

/**
 * Aperçu du dossier : on emprunte l'image d'un fichier qu'il contient — celle
 * du premier fichier qui a un aperçu, sinon celle du premier maillage, sinon
 * celle du premier fichier dont le format est prévisualisable par le backend.
 * `null` si rien n'est représentable.
 */
const preview = computed<FileInfo | null>(() => {
  const files = props.folder.files
  return (
    files.find((f) => f.image) ??
    files.find((f) => viewerOf(f.rel) === 'mesh') ??
    files.find((f) => hasPreview(f.rel)) ??
    null
  )
})

/** Aperçu statique (mode `image`) ou vignette 3D (mode `3d`), comme les cartes
 * de fichier. */
const showImage = computed(() => props.displayMode === 'image' && !!preview.value?.image)
const show3d = computed(() =>
  preview.value ? showsViewer(preview.value.rel, props.displayMode) : false,
)
/**
 * L'aperçu du dossier est emprunté à l'un de ses fichiers : s'il ne charge pas
 * (fichier déplacé depuis le scan), on montre le repli au lieu d'une image
 * cassée.
 */
const imageFailed = ref(false)
watch(
  () => preview.value?.image,
  () => (imageFailed.value = false),
)

// ── Menu contextuel (clic droit) ────────────────────────────────────────────
const { t } = useI18n()
const menu = reactive({ open: false, x: 0, y: 0 })

// `can` vient de `useAuth()` (pas d'auto-import) : voir `FileItem`.
const { can } = useAuth()

function openMenu(event: MouseEvent) {
  // Rien à proposer : un menu vide vaut moins qu'aucun menu.
  if (!menuItems.value.length) return
  menu.open = true
  menu.x = event.clientX
  menu.y = event.clientY
}

/** Actions du menu contextuel, limitées à ce que le compte peut faire. */
const menuItems = computed(() => {
  const items = []
  if (can(PERM.modelRename)) {
    items.push({ key: 'rename', label: t('rename.title'), icon: 'i-lucide-pencil' })
  }
  if (can(PERM.modelDelete)) {
    items.push({ key: 'delete', label: t('delete.title'), icon: 'i-lucide-trash-2', danger: true })
  }
  return items
})

const { start: startRename } = useRename()
const { start: startDelete } = useDelete()

function onMenuSelect(key: string) {
  menu.open = false
  // `count` : ce que la suppression emporte, annoncé avant de confirmer.
  const cible = {
    rel: folderRel.value,
    label: props.folder.name,
    kind: 'folder' as const,
    count: props.folder.count,
  }

  if (key === 'rename') startRename(cible)
  if (key === 'delete') startDelete(cible)
}

// ── Sélection multiple, glisser-déposer et cible de dépôt ──────────────────
const { active: selectionActive, selected, isSelecting, toggle: toggleSelection } = useSelection()
const {
  allowed: canMove,
  pending: movePending,
  dragging,
  isInternalDrag,
  startDrag,
  endDrag,
  canDropOn,
  dropOn,
} = useMove()

/** Coché en mode sélection. */
const chosen = computed(() => selectionActive.value && isSelecting(folderRel.value))
/** Élément tel que la sélection le retient. */
const selectionItem = computed(() => ({
  rel: folderRel.value,
  label: props.folder.name,
  kind: 'folder' as const,
  count: props.folder.count,
}))
/** Carte en cours de glisser (atténuée pendant le geste). */
const isDragging = computed(() => canMove.value && dragging.value.includes(folderRel.value))

/**
 * Glisser une carte sélectionnée emporte **toute la sélection** ; glisser une
 * carte non sélectionnée n'emporte qu'elle.
 */
function onDragStart(event: DragEvent) {
  if (!canMove.value || movePending.value) {
    event.preventDefault()
    return
  }
  const paths = isSelecting(folderRel.value)
    ? selected.value.map((item) => item.rel)
    : [folderRel.value]
  startDrag(event, paths)
}

// ── Cible de dépôt ─────────────────────────────────────────────────────────
// Un compteur absorbe les `dragenter`/`dragleave` des enfants : sans lui,
// la surbrillance clignoterait au passage de la vignette au texte.
const dropOver = ref(false)
let dropDepth = 0

/** Le glisser courant peut-il atterrir dans ce dossier ? */
function acceptsDrag(event: DragEvent): boolean {
  return (
    canMove.value &&
    !movePending.value &&
    isInternalDrag(event) &&
    canDropOn(dragging.value, folderRel.value)
  )
}

function onDragEnter(event: DragEvent) {
  if (!acceptsDrag(event)) return
  event.preventDefault()
  dropDepth += 1
  dropOver.value = true
}

function onDragLeave() {
  if (!dropOver.value) return
  dropDepth = Math.max(0, dropDepth - 1)
  if (!dropDepth) dropOver.value = false
}

function onDragOver(event: DragEvent) {
  if (!acceptsDrag(event)) return
  // Sans `preventDefault`, le navigateur refuse le dépôt.
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
}

function onDrop(event: DragEvent) {
  // Un fichier venu du bureau (types `Files`) remonte au layout : sa zone de
  // dépôt l'envoie dans le dossier de la page.
  if (!isInternalDrag(event)) return
  dropDepth = 0
  dropOver.value = false
  event.preventDefault()
  // Le layout a sa propre zone de dépôt (envoi de fichiers), qui n'a rien à
  // faire d'un déplacement interne.
  event.stopPropagation()
  if (!canMove.value) return
  void dropOn(event, folderRel.value)
}
</script>

<template>
  <article
    class="model-card model-card--file"
    :class="{
      'model-card--selected': chosen,
      'model-card--selecting': selectionActive,
      'model-card--dragging': isDragging,
      'model-card--drop': dropOver,
    }"
    :draggable="canMove && !movePending"
    @dragstart="onDragStart"
    @dragend="endDrag"
    @dragenter="onDragEnter"
    @dragleave="onDragLeave"
    @dragover="onDragOver"
    @drop="onDrop"
    @contextmenu.prevent.stop="openMenu"
  >
    <NuxtLink
      :to="href"
      class="model-card__link"
      :class="{ 'model-card__link--pick': selectionActive }"
      :tabindex="selectionActive ? -1 : undefined"
      :draggable="false"
    >
      <div class="model-card__preview">
        <img
          v-if="showImage && !imageFailed"
          :src="fileUrl(preview!.image!, preview!.image_version)"
          :alt="folder.name"
          class="model-card__img"
          loading="lazy"
          draggable="false"
          @error="imageFailed = true"
        />
        <ModelThumbnail v-else-if="show3d" :rel="preview!.rel" />
        <div v-else class="model-card__ph ph--other">
          <span class="folder-icon">📁</span>
        </div>
        <span class="folder-count">{{ folder.count }}</span>
        <span v-if="folder.note" class="note-badge" :title="$t('folder.hasNote')">📝</span>
      </div>
      <div class="model-card__body">
        <span class="model-card__name" :title="folder.name">{{ folder.name }}</span>
        <span class="model-card__meta">
          {{ $t('folder.meta', { count: folder.count, when }, folder.count) }}
        </span>
      </div>
    </NuxtLink>

    <!-- En mode sélection, un bouton transparent recouvre la carte : le lien
         dessous n'est ni cliquable ni tabulable (`pointer-events: none`,
         `tabindex=-1`), et tout clic (dé)sélectionne au lieu de naviguer. -->
    <button
      v-if="selectionActive"
      type="button"
      role="checkbox"
      class="model-card__pick"
      :aria-checked="chosen"
      :aria-label="$t('selection.toggle', { name: folder.name })"
      @click="toggleSelection(selectionItem)"
    >
      <span class="model-card__check" :class="{ 'model-card__check--on': chosen }" aria-hidden="true">
        <UIcon v-if="chosen" name="i-lucide-check" />
      </span>
    </button>

    <CardMenu
      :open="menu.open"
      :x="menu.x"
      :y="menu.y"
      :items="menuItems"
      :label="folder.name"
      @select="onMenuSelect"
      @close="menu.open = false"
    />
  </article>
</template>
