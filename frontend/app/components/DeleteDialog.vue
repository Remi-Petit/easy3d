<script setup lang="ts">
/**
 * Fenêtre de **confirmation** d'une suppression, montée une seule fois par le
 * layout (voir `useDelete`).
 *
 * Une suppression ne se rattrape pas : on annonce donc précisément ce qui part —
 * le nom, et pour un dossier le nombre de fichiers qu'il emporte.
 */
const { t } = useI18n()
const { target, targets, open, pending, error, close, submit } = useDelete()

/** Suppression de plusieurs éléments (barre de sélection). */
const multiple = computed(() => targets.value.length > 1)

/** Avertissement adapté à l'élément (et à ce qu'il contient). */
const warning = computed(() => {
  if (multiple.value) {
    return t('selection.whatMany', { count: targets.value.length })
  }
  const item = target.value
  if (!item) return ''

  return item.kind === 'folder'
    ? t('delete.whatFolder', { name: item.label, count: item.count ?? 0 }, item.count ?? 0)
    : t('delete.whatFile', { name: item.label })
})

/** Sous-titre : le chemin, ou les noms quand il y en a plusieurs. */
const description = computed(() => {
  if (!multiple.value) return target.value?.rel ?? ''
  const names = targets.value.map((item) => item.label)
  return names.length > 3 ? `${names.slice(0, 3).join(' · ')} …` : names.join(' · ')
})
</script>

<template>
  <UModal v-model:open="open" :title="$t('delete.title')" :description="description">
    <template #body>
      <p class="confirm__warning">{{ warning }}</p>
      <!-- Le refus du backend reste affiché ici : la fenêtre ne se ferme pas. -->
      <p v-if="error" class="confirm__error">{{ error }}</p>
    </template>

    <template #footer>
      <div class="confirm__actions">
        <button type="button" class="confirm__cancel" :disabled="pending" @click="close">
          {{ $t('delete.cancel') }}
        </button>
        <button
          type="button"
          class="confirm__confirm confirm__confirm--danger"
          :disabled="pending"
          @click="submit"
        >
          {{ $t('delete.confirm') }}
        </button>
      </div>
    </template>
  </UModal>
</template>
