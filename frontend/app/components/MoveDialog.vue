<script setup lang="ts">
/**
 * Fenêtre « Déplacer », montée **une seule fois** par le layout (voir
 * `useMove`).
 *
 * Ouverte par la barre de sélection ; le glisser-déposer d'une carte sur une
 * carte dossier n'y passe pas. La liste des dossiers est relue à chaque
 * ouverture (`/api/models` ponctuel, pas de WebSocket ici) : un dossier créé
 * entre-temps est donc proposé.
 *
 * Les destinations impossibles sont grisées — celles où les éléments sont déjà,
 * et pour un dossier, lui-même et ses descendants : le client ne propose pas
 * un geste que le backend refuserait.
 */
import type { ModelsResponse } from '~/composables/useModels'
import { folderOptions, movableTo, type FolderOption } from '~/utils/move'

const { t } = useI18n()
const { dialog, destination, error, open, pending, close, submit } = useMove()

const options = ref<FolderOption[]>([])
const loading = ref(false)

const paths = computed(() => dialog.value ?? [])

/** `true` si au moins un élément choisi peut aller dans ce dossier. */
function reachable(rel: string): boolean {
  return movableTo(paths.value, rel).length > 0
}

/** Libellé d'une destination : « Racine » pour la racine, le chemin sinon. */
function label(option: FolderOption): string {
  return option.rel === '' ? t('move.root') : option.rel
}

/** Confirmer demande une destination choisie qui accepte les éléments. */
const ready = computed(
  () => destination.value !== null && reachable(destination.value) && !pending.value,
)

/** Aperçu de ce qui part : les noms, bornés pour ne pas noyer la fenêtre. */
const items = computed(() => {
  const names = paths.value.map((rel) => basename(rel))
  return names.length > 6 ? [...names.slice(0, 6), '…'] : names
})

watch(open, async (isOpen) => {
  if (!isOpen) return
  loading.value = true
  try {
    const models = await $fetch<ModelsResponse>('/api/models')
    options.value = folderOptions(models)
  } catch {
    options.value = folderOptions({ folders: {} })
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <UModal v-model:open="open" :title="$t('move.title')" :description="$t('move.description')">
    <template #body>
      <p class="move__what" :title="paths.join('\n')">{{ items.join(' · ') }}</p>

      <div class="move__folders" role="radiogroup" :aria-label="$t('move.destination')">
        <button
          v-for="option in options"
          :key="`dest:${option.rel}`"
          type="button"
          role="radio"
          class="move__folder"
          :class="{ 'move__folder--on': destination === option.rel }"
          :style="{ paddingLeft: `${12 + option.depth * 16}px` }"
          :aria-checked="destination === option.rel"
          :title="option.rel || $t('move.root')"
          :disabled="!reachable(option.rel) || pending"
          @click="destination = option.rel"
        >
          <UIcon
            :name="option.rel === '' ? 'i-lucide-house' : 'i-lucide-folder'"
            class="move__folder-icon"
          />
          <span>{{ label(option) }}</span>
        </button>
        <p v-if="loading" class="move__loading">{{ $t('common.loading') }}</p>
      </div>

      <!-- Le refus du backend reste affiché ici : la fenêtre ne se ferme pas. -->
      <p v-if="error" class="move__error">{{ error }}</p>
    </template>

    <template #footer>
      <div class="move__actions">
        <button type="button" class="move__cancel" :disabled="pending" @click="close">
          {{ $t('move.cancel') }}
        </button>
        <button type="button" class="move__confirm" :disabled="!ready" @click="submit">
          {{ $t('move.confirm') }}
        </button>
      </div>
    </template>
  </UModal>
</template>
