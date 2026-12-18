<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'
import { PERM } from '~/utils/permissions'

// Layout global : coquille « dashboard » fournie par Nuxt UI (sidebar +
// panneau), habillée avec les tokens de l'app (voir `main.css`).
//
// La sidebar porte l'identité de l'app, la navigation et l'état du backend.
// Le panneau porte, en haut, le titre de la **page courante** — déduit de la
// route, donc identique côté serveur et client — puis la barre de filtres,
// collée sous ce titre.
const route = useRoute()
const router = useRouter()
const header = usePageHeaderState()
const { t } = useI18n()

/**
 * Version du projet, injectée par `nuxt.config.ts` depuis `package.json` :
 * c'est le repère qui dit quel build tourne réellement (backend et frontend
 * portent la même version, `scripts/bump-version.mjs` les tient alignés).
 */
const version = useRuntimeConfig().public.version

/**
 * Dépôt du projet, cible de l'icône GitHub posée à côté de la version : on
 * cherche le code au même endroit que le numéro de build, quand on doute de ce
 * qui tourne.
 */
const repoUrl = useRuntimeConfig().public.repoUrl

// Barre de filtre globale (recherche, types, tri), partagée avec les pages.
const { query, sortMode, types, availableTypes, hasTypeFilter, sortLabel, sortIcon, cycleSort, toggle, clearTypes } =
  useFilter()

// Envoi de fichiers : le dépôt (voir plus bas) et la barre d'outils partagent le
// même état, donc le même avancement (voir `useUpload`).
const { upload } = useUpload()

// Recherche assistée : le bouton n'est proposé que si un fournisseur est
// configuré (voir `useAiSearch` et l'écran d'administration).
//
// Les refs sont déstructurées : dans un template, seules les refs de premier
// niveau du `setup` sont dépliées automatiquement.
const {
  configured: aiReady,
  mode: aiMode,
  query: aiQuestion,
  loading: aiLoading,
  run: runAi,
  toggle: toggleAi,
  close: closeAi,
  refresh: refreshAi,
} = useAiSearch()
onMounted(() => {
  void refreshAi()
})

// Compte connecté : la gestion des comptes est **facultative**, donc le bloc du
// pied de sidebar n'apparaît que si le serveur l'applique et qu'un compte est
// ouvert. L'état est déjà à jour — la garde `auth.global.ts` l'a interrogé avant
// d'afficher la page — inutile de redemander.
const { user: authUser, status: authStatus, signOut, can } = useAuth()

// Nouvelle version publiée : mettre à jour l'installation est un acte
// d'administration, c'est donc à elle qu'on s'adresse (`config.read`). Sans
// comptes, `can()` répond `true` partout — la pastille suit le reste de
// l'administration.
//
// La vérification est demandée **une fois** par chargement de l'application, et
// l'endpoint la met en cache six heures (voir `useUpdate` et
// `server/api/update.get.ts`) : aucun sondage répété côté navigateur.
const {
  latest: updateLatest,
  available: updateAvailable,
  url: updateUrl,
  refresh: refreshUpdate,
} = useUpdate()
const showUpdate = computed(() => updateAvailable.value && can(PERM.configRead))
onMounted(() => {
  if (can(PERM.configRead)) void refreshUpdate()
})

// ── Sélection multiple et déplacement ───────────────────────────────────────
// L'état vit dans `useSelection` / `useMove` (partagé avec les cartes) : la
// barre d'outils ouvre le mode sélection, la barre d'actions (sous la recherche)
// déplace ou supprime la sélection. Le glisser-déposer d'une carte sur une
// carte dossier passe par `useMove` sans passer ici.
const {
  active: selectionActive,
  selected: selectionItems,
  count: selectionCount,
  rels: selectionRels,
  start: startSelection,
  stop: stopSelection,
} = useSelection()
const {
  startDialog: startMoveDialog,
  close: closeMoveDialog,
  isInternalDrag,
} = useMove()
const { startMany: startDeleteMany } = useDelete()

/** La sélection n'a d'intérêt que si déplacer ou supprimer est permis. */
const canSelect = computed(() => can(PERM.modelRename) || can(PERM.modelDelete))

function toggleSelectionMode() {
  if (selectionActive.value) stopSelection()
  else startSelection()
}

function openMoveDialog() {
  if (!selectionRels.value.length) return
  startMoveDialog(selectionRels.value)
}

function deleteSelection() {
  if (!selectionItems.value.length) return
  startDeleteMany(
    selectionItems.value.map((item) => ({
      rel: item.rel,
      label: item.label,
      kind: item.kind,
      count: item.count,
    })),
  )
}

/** Échap quitte le mode sélection (sauf si une fenêtre modale l'absorbe). */
function onSelectionKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !selectionActive.value) return
  if (document.querySelector('[role="dialog"]')) return
  stopSelection()
}
onMounted(() => document.addEventListener('keydown', onSelectionKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onSelectionKeydown))

/** `true` sur la page des comptes (`/admin/accounts`). */
const isAccounts = computed(() => route.path.startsWith('/admin/accounts'))

/** `true` sur le journal d'audit (`/admin/audit`). */
const isJournal = computed(() => route.path.startsWith('/admin/audit'))

/** `true` sur « mon compte » (`/account`). */
const isAccount = computed(() => route.path.startsWith('/account'))

/** `true` sur la page d'administration : section distincte du catalogue. */
const isAdmin = computed(() => route.path.startsWith('/admin'))

/** Titre de la page courante, déduit de la route (pas de flash à l'hydratation). */
const title = computed(() => {
  if (isAccount.value) return t('nav.account')
  if (isAccounts.value) return t('nav.accounts')
  if (isJournal.value) return t('nav.journal')
  if (isAdmin.value) return t('nav.admin')
  // Dossiers et fichiers sont désignés par un chemin relatif : le titre de la
  // page est le **dernier** segment (un sous-dossier ne réaffiche pas sa parenté).
  if (route.params.name) return basename(decodeURIComponent(String(route.params.name)))
  if (route.params.rel) return basename(decodeURIComponent(String(route.params.rel)))
  return t('catalog.title')
})

const isHome = computed(() => route.path === '/')

/**
 * Barre de recherche du catalogue : ni sur la vue d'un fichier, ni ailleurs
 * qu'au catalogue.
 *
 * « Mon compte » n'est pas sous `/admin`, mais n'a pas plus à filtrer des
 * modèles qu'une page d'administration : sans cette exclusion, sa route
 * héritait de la barre entière — recherche, tri, envoi de fichiers et puces de
 * formats, tous branchés sur le catalogue et donc sans effet ici.
 */
const showFilter = computed(
  () => !route.params.rel && !isAdmin.value && !isAccount.value,
)

/**
 * Recherche assistée ouverte, et applicable ici.
 *
 * `showFilter` la limite aux pages du catalogue : la barre d'outils disparaît
 * sur l'administration et sur la vue d'un fichier, le mode n'y aurait plus de
 * point d'entrée. Le journal d'audit a la sienne (`pages/admin/audit.vue`) : il
 * n'y a pas de recherche de modèles, mais les mêmes commandes.
 */
const aiPanel = computed(() => showFilter.value && aiMode.value)

/**
 * Changer de page referme la recherche assistée.
 *
 * Le mode est un état **partagé** (`useState`, voir `useAiSearch`) : sans ça, une
 * question posée depuis le catalogue continuait de remplacer la page suivante —
 * on ouvrait un dossier et on retombait sur la réponse.
 *
 * La réponse, elle, n'est pas oubliée : ✦ la rouvre telle quelle, et « ✕ Effacer »
 * reste le seul geste qui l'efface.
 *
 * On écoute la route du **routeur**, et non celle du layout : celle du layout
 * passe par un proxy que Nuxt ne rafraîchit qu'au rendu de la page (voir plus
 * bas), si bien que ce `watch`-là ne se déclenchait jamais quand le panneau
 * remplaçait la page.
 */
watch(
  () => router.currentRoute.value.fullPath,
  () => {
    closeAi()
    // Changer de page vide la sélection et referme un éventuel dialogue de
    // déplacement : les chemins retenus désignaient l'ancienne vue.
    closeMoveDialog()
    stopSelection()
  },
)

/**
 * Dossier d'accueil d'un envoi de fichiers : celui de la page courante quand on
 * est dans un dossier, sinon la racine du catalogue.
 */
const uploadFolder = computed(() =>
  route.params.name ? decodeURIComponent(String(route.params.name)) : null,
)

// ── Clic droit sur le fond de la page : créer un dossier ────────────────────
//
// Le menu est celui des cartes (`CardMenu`) : un clic droit dans le vide doit
// proposer la même chose qu'ailleurs — ici, le seul geste qui n'a pas de bouton,
// créer un dossier **vide**. Le dossier d'accueil est celui de la page (un
// sous-dossier se crée là où l'on est).
//
// Les cartes, la note et les champs ont leurs propres menus (ou celui du
// navigateur) : on ne prend la main que sur le fond.
const { start: startNewFolder } = useNewFolder()

const pageMenu = reactive({ open: false, x: 0, y: 0 })

/** Entrées du menu de fond, limitées à ce que le compte peut faire. */
const pageMenuItems = computed(() => {
  if (!showFilter.value || !can(PERM.modelUpload)) return []
  return [{ key: 'new-folder', label: t('newFolder.title'), icon: 'i-lucide-folder-plus' }]
})

function onPageContextMenu(event: MouseEvent) {
  if (!pageMenuItems.value.length) return
  const target = event.target as HTMLElement | null
  // `header` = barre de titre, `.topbar` = recherche/filtres, `.ai` = résultats
  // de la recherche assistée : pas des zones de rangement.
  if (
    target?.closest(
      '.model-card, .note, header, .topbar, .ai, a, button, input, textarea, select, [contenteditable="true"]',
    )
  ) {
    return
  }
  // Seulement quand le menu s'ouvre : ailleurs, le menu du navigateur reste le
  // sien (copier un chemin, etc.).
  event.preventDefault()
  pageMenu.open = true
  pageMenu.x = event.clientX
  pageMenu.y = event.clientY
}

function onPageMenuSelect(key: string) {
  pageMenu.open = false
  if (key === 'new-folder') startNewFolder({ parent: uploadFolder.value ?? '' })
}

/**
 * Dépôt de fichiers sur le catalogue.
 *
 * `dragenter`/`dragleave` se déclenchent aussi pour chaque élément survolé :
 * un compteur évite que le voile clignote au passage d'un enfant à l'autre.
 * Le droit d'ajouter des fichiers est vérifié **ici** : sans lui, le voile
 * n'apparaît pas et un dépôt est simplement ignoré.
 */
const dragging = ref(false)
let dragDepth = 0

/** Seuls les fichiers nous intéressent (pas un texte ni un lien glissé). */
function droppingFiles(event: DragEvent) {
  if (!can(PERM.modelUpload)) return false
  return Array.from(event.dataTransfer?.types ?? []).includes('Files')
}

function onDragEnter(event: DragEvent) {
  if (!droppingFiles(event)) return
  dragDepth += 1
  dragging.value = true
}

function onDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1)
  if (!dragDepth) dragging.value = false
}

function onDragOver(event: DragEvent) {
  // Sans `preventDefault`, le navigateur refuse le dépôt — et ouvrirait le
  // fichier déposé à la place.
  if (droppingFiles(event)) event.preventDefault()
}

async function onDrop(event: DragEvent) {
  // Un glisser interne (carte → dossier) n'est pas un envoi de fichiers : les
  // cartes le traitent, et s'il retombe sur le fond il ne doit rien faire.
  if (isInternalDrag(event)) return
  event.preventDefault()
  dragDepth = 0
  dragging.value = false

  const data = event.dataTransfer
  if (!data) return
  // `dropPicks` lit les entrées du `DataTransfer` avant son premier `await` :
  // elles ne sont valides que le temps de l'événement.
  void upload(await dropPicks(data), uploadFolder.value ?? '')
}

const placeholder = computed(() =>
  route.params.name ? t('filter.placeholderFolder') : t('filter.placeholder'),
)

/**
 * Titre de l'en-tête. Sur l'accueil, il est suivi du nombre de fichiers
 * (`Models - 11`) ; le compteur n'apparaît qu'une fois les données chargées,
 * pour éviter un « Models - 0 » au premier rendu.
 */
const displayTitle = computed(() => {
  if (!isHome.value || !header.value.count) return title.value
  return `${title.value}  (${header.value.count})`
})

/**
 * État du backend, décidé **en un seul endroit** : `live` (WebSocket),
 * `polling` (repli périodique : ni temps réel, ni en panne) ou `offline` (plus
 * rien ne remonte). Le libellé et le voyant du pied en dérivent tous les deux,
 * donc ils ne peuvent pas se contredire — et le voyant dit la même chose en
 * couleur : vert, orange, rouge.
 */
const backendState = computed<'live' | 'polling' | 'offline'>(() =>
  header.value.live ? 'live' : header.value.offline ? 'offline' : 'polling',
)
const statusLabel = computed(() => t(`status.${backendState.value}`))

/** Routes rattachées à une section dont l'URL ne porte pas le préfixe. */
const SECTION_ROUTES: Record<string, string[]> = {
  '/': ['/folders', '/files'],
}

/** Une entrée est active si la route courante appartient à sa section. */
function isActive(to: string) {
  return route.path === to || (SECTION_ROUTES[to] ?? []).some((p) => route.path.startsWith(p))
}

/**
 * Navigation : une seule section pour l'instant (le catalogue) ; ajouter une
 * page = ajouter une entrée ici.
 *
 * La section « Système » n'apparaît qu'avec les droits correspondants : les
 * gardes de `/admin` renvoient de toute façon au catalogue, mais proposer une
 * entrée qui mène à un refus est la pire façon d'annoncer un droit manquant.
 *
 * Les entrées de **comptes** demandent en plus que les comptes existent :
 * `can()` répond `true` partout quand l'authentification est éteinte (c'est
 * voulu, l'application est ouverte), donc sans cette condition la barre
 * proposait « Comptes » sur une installation qui n'en a aucun — une page vide,
 * et sans même de quoi la remplir.
 */
const navItems = computed<NavigationMenuItem[]>(() => {
  const items: NavigationMenuItem[] = [
    { type: 'label', label: t('nav.catalog') },
    { label: t('nav.models'), icon: 'i-lucide-box', to: '/', active: isActive('/') },
  ]

  const systeme: NavigationMenuItem[] = []
  if (can(PERM.configRead)) {
    systeme.push({
      label: t('nav.admin'),
      icon: 'i-lucide-settings',
      to: '/admin',
      active: isAdmin.value && !isAccounts.value && !isJournal.value,
    })
  }
  if (authStatus.value.enabled && (can(PERM.usersRead) || can(PERM.rolesRead))) {
    systeme.push({
      label: t('nav.accounts'),
      icon: 'i-lucide-users',
      to: '/admin/accounts',
      active: isAccounts.value,
    })
  }
  // Le journal se lit avec les comptes : c'est le même sujet (et le même droit),
  // et il est **vide par construction** sans eux (`journal::recent`) — l'entrée
  // n'a donc rien à proposer sur une installation ouverte.
  if (authStatus.value.enabled && can(PERM.usersRead)) {
    systeme.push({
      label: t('nav.journal'),
      icon: 'i-lucide-scroll-text',
      to: '/admin/audit',
      active: isJournal.value,
    })
  }
  // « Mon compte » n'a de sens qu'avec des comptes : c'est là qu'on change son
  // mot de passe et qu'on crée ses jetons d'API.
  if (authStatus.value.enabled) {
    systeme.push({
      label: t('nav.account'),
      icon: 'i-lucide-user',
      to: '/account',
      active: isAccount.value,
    })
  }
  if (systeme.length) items.push({ type: 'label', label: t('nav.system') }, ...systeme)

  return items
})

/**
 * Habillage de la navigation : entrées bien détachées (pastille arrondie sur
 * l'entrée active) et intitulé de section en petites capitales.
 */
const navUi = {
  list: 'flex flex-col gap-1',
  label: 'px-3 pt-1 pb-1 text-[0.7rem] font-semibold uppercase tracking-wider text-dimmed',
  link: 'px-3 py-2.5 gap-3 before:rounded-lg',
}
</script>

<template>
  <!--
    Coquille Nuxt UI : `UDashboardGroup` gère la mise en page (sidebar à
    gauche + panneau de contenu) et bascule la sidebar en tiroir sous `lg`.
  -->
  <UDashboardGroup>
    <!--
      Largeur fixée par `.app-sidebar` (Nuxt UI dimensionne en % de la
      fenêtre). Ni `resizable` ni `collapsible` : sur desktop le bouton de
      repli (UDashboardSidebarToggle) est `lg:hidden`, une sidebar repliée
      serait impossible à rouvrir. `bg-muted` = un cran plus clair que la
      page, pour que la pastille active du menu (bg-elevated) ressorte.
    -->
    <UDashboardSidebar
      id="easy3d"
      class="app-sidebar"
      :menu="{ title: $t('nav.menuTitle'), description: $t('nav.menuDescription') }"
      :ui="{ root: 'bg-muted' }"
    >
      <!-- Identité de l'app. -->
      <template #header>
        <div class="brand">
          <div class="logo">3D</div>
          <div>
            <p class="brand__name">easy3d</p>
            <small>{{ $t('app.tagline') }}</small>
          </div>
        </div>
      </template>

      <!-- Navigation : intitulé de section + entrées. `color="neutral"` =
           libellé blanc sur pastille grise pour l'entrée active. -->
      <UNavigationMenu :items="navItems" orientation="vertical" color="neutral" :ui="navUi" />

      <!-- Pied de sidebar : le choix de la langue, puis le compte connecté —
           c'est l'action qu'on vient y chercher — et **tout en bas** l'état du
           backend avec la version, qui ferment la colonne. -->
      <template #footer>
        <div class="foot">

          <!-- La langue se choisit dans un popup, avec sa recherche (voir
               `LanguagePicker.vue`) : le bouton ne fait que l'ouvrir. -->
          <LanguagePicker />

          <!-- Compte connecté (`EASY3D_AUTH`), sous la langue. Absent d'une
               installation sans comptes : le pied de sidebar est alors celui
               d'avant. -->
          <div v-if="authUser" class="sidebar-user">
            <span class="sidebar-user__who" :title="authUser.email">{{ authUser.username }}</span>
            <button
              type="button"
              class="sidebar-user__out"
              :title="$t('auth.signOut')"
              :aria-label="$t('auth.signOut')"
              @click="signOut()"
            >
              <UIcon name="i-lucide-log-out" />
            </button>
          </div>

          <!-- Nouvelle version publiée (`GET /api/update`, cache serveur de six
               heures) : un lien vers la page de la release, sur sa **propre
               ligne** — l'état du backend, la version et l'icône du dépôt
               saturent déjà la dernière. Absente quand tout est à jour, quand
               la vérification a échoué (hors ligne, miroir sans API) et pour
               qui n'a pas le droit d'entrer dans les réglages. -->
          <a
            v-if="showUpdate"
            :href="updateUrl"
            class="update"
            target="_blank"
            rel="noopener noreferrer"
            :title="$t('nav.updateAvailable', { version: updateLatest })"
            :aria-label="$t('nav.updateAvailable', { version: updateLatest })"
          >
            <UIcon name="i-lucide-arrow-up-right" />
            <span>v{{ updateLatest }}</span>
          </a>

          <!-- État du backend et version du projet sur la **même ligne**, sous le
               compte : la version ferme la ligne, à droite de la colonne. Absent
               d'une installation sans comptes, c'est le compte qui manque
               au-dessus — l'ordre des deux autres ne bouge pas. -->
          <div class="stats">
            <span class="status">
              <span class="dot" :class="backendState" /> {{ statusLabel }}
            </span>
            <!-- Version et son lien vers le dépôt, dans le même bloc : l'icône
                 se range **après** le numéro, donc la ligne ferme toujours à
                 droite de la colonne. -->
            <span class="version">
              <span>v{{ version }}</span>
              <a
                :href="repoUrl"
                class="version__repo"
                target="_blank"
                rel="noopener noreferrer"
                title="GitHub"
                aria-label="GitHub"
              >
                <UIcon name="i-lucide-github" />
              </a>
            </span>
          </div>
        </div>
      </template>
    </UDashboardSidebar>

    <!--
      Zone de dépôt : tout le panneau de contenu. Les écouteurs sont posés sur
      le panneau — `UDashboardPanel` transmet ses attributs à son élément racine
      — et le voile est rendu dans le corps, donc sous l'en-tête.
    -->
    <UDashboardPanel
      id="catalog"
      class="drop"
      :ui="{ body: 'p-0 sm:p-0 gap-0' }"
      @contextmenu="onPageContextMenu"
      @dragenter="onDragEnter"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <!--
        En-tête : titre de la page courante. Sur les pages de détail, il est
        complété par le contexte (nombre de fichiers, type et date) ; sur
        l'accueil, le titre "Models" se suffit à lui-même.
        La navbar porte aussi la bascule du tiroir sous `lg`.
      -->
      <template #header>
        <UDashboardNavbar>
          <template #title>{{ displayTitle }}</template>
          <template #trailing>
            <small v-if="!isHome" class="navbar__subtitle">{{ header.subtitle }}</small>
          </template>
        </UDashboardNavbar>
      </template>

      <template #body>
        <!-- Barre de recherche + filtres, collée sous l'en-tête pendant le
             défilement. -->
        <div v-if="showFilter" class="topbar">
          <div class="toolbar">
            <!--
              En recherche assistée, le champ ne filtre plus : il reçoit la
              description de ce que l'on cherche, et `Entrée` lance la
              recherche (qui prend plusieurs secondes).
            -->
            <div v-if="aiMode" class="search search--ai">
              <span class="icon">✦</span>
              <input
                v-model="aiQuestion"
                type="text"
                :placeholder="$t('ai.placeholder')"
                :disabled="aiLoading"
                @keydown.enter="runAi()"
              />
              <button
                type="button"
                class="search__go"
                :disabled="aiLoading || !aiQuestion.trim()"
                :aria-label="$t('ai.submit')"
                :title="$t('ai.submit')"
                @click="runAi()"
              >
                {{ aiLoading ? '…' : '→' }}
              </button>
            </div>

            <div v-else class="search">
              <span class="icon">🔍</span>
              <input v-model="query" type="text" :placeholder="placeholder" />
            </div>

            <!--
              Bascule de la recherche assistée. Désactivée tant qu'aucun
              fournisseur n'est configuré : l'explication s'affiche au survol,
              dans une infobulle maison (le `title` natif arrive après une
              seconde, sans style, et n'apparaît pas toujours sur un bouton
              désactivé). `aria-describedby` garde le texte lisible par un
              lecteur d'écran.
            -->
            <span class="ai-toggle">
              <button
                type="button"
                class="ai-btn"
                :class="{ 'ai-btn--on': aiMode }"
                :disabled="!aiReady"
                :aria-pressed="aiMode"
                aria-describedby="ai-btn-help"
                @click="toggleAi()"
              >
                ✦ {{ $t('ai.button') }}
              </button>
              <span id="ai-btn-help" class="ai-toggle__tip" role="tooltip">
                {{ aiReady ? $t('ai.open') : $t('ai.needSetup') }}
              </span>
            </span>

            <button
              v-if="!aiMode"
              type="button"
              class="sort"
              :class="`sort--${sortMode}`"
              :title="$t('filter.sortHint', { mode: sortLabel })"
              :aria-label="$t('filter.sortBy', { mode: sortLabel })"
              @click="cycleSort"
            >
              <span class="sort__icon">{{ sortIcon }}</span>
              <span class="sort__label">{{ $t('filter.date') }}</span>
            </button>

            <!-- Ajout de fichiers/dossiers dans le catalogue (le dossier
                 courant sert d'accueil quand on est dans un dossier). -->
            <UploadButton v-if="!aiMode && can(PERM.modelUpload)" :folder="uploadFolder" />

            <!-- Sélection multiple : les cartes passent en cases à cocher et un
                 clic sélectionne au lieu d'ouvrir. Masqué pendant la recherche
                 assistée (le catalogue est remplacé par ses résultats). -->
            <button
              v-if="!aiMode && canSelect"
              type="button"
              class="select-toggle"
              :class="{ 'select-toggle--on': selectionActive }"
              :aria-pressed="selectionActive"
              :title="selectionActive ? $t('selection.cancel') : $t('selection.hint')"
              @click="toggleSelectionMode"
            >
              <UIcon
                :name="selectionActive ? 'i-lucide-x' : 'i-lucide-square-check'"
                class="select-toggle__icon"
              />
              <span>{{ selectionActive ? $t('selection.cancel') : $t('selection.start') }}</span>
            </button>
          </div>

          <!-- Barre d'actions de la sélection : le compteur, puis les gestes
               permis par le compte (déplacer, supprimer). -->
          <div v-if="selectionActive" class="selection-bar">
            <span class="selection-bar__count">
              {{ $t('selection.count', { count: selectionCount }) }}
            </span>
            <span class="selection-bar__hint">{{ $t('selection.hint') }}</span>
            <span class="selection-bar__spacer" />
            <button
              v-if="can(PERM.modelRename)"
              type="button"
              class="selection-bar__btn"
              :disabled="!selectionCount"
              @click="openMoveDialog"
            >
              <UIcon name="i-lucide-folder-input" class="selection-bar__icon" />
              <span>{{ $t('selection.move') }}</span>
            </button>
            <button
              v-if="can(PERM.modelDelete)"
              type="button"
              class="selection-bar__btn selection-bar__btn--danger"
              :disabled="!selectionCount"
              @click="deleteSelection"
            >
              <UIcon name="i-lucide-trash-2" class="selection-bar__icon" />
              <span>{{ $t('selection.delete') }}</span>
            </button>
          </div>

          <!-- Filtre par type : formats détectés dans la vue courante. -->
          <div v-if="availableTypes.length > 1 && !aiMode" class="types">
            <button
              v-for="entry in availableTypes"
              :key="entry.type"
              type="button"
              class="types__item"
              :class="{ 'types__item--on': types.includes(entry.type) }"
              :aria-pressed="types.includes(entry.type)"
              :title="$t('filter.typeTitle', { count: entry.count, type: entry.type.toUpperCase() }, entry.count)"
              @click="toggle(entry.type)"
            >
              {{ entry.type.toUpperCase() }} <b>{{ entry.count }}</b>
            </button>
            <button v-if="hasTypeFilter" type="button" class="types__clear" @click="clearTypes()">
              {{ $t('filter.clear') }}
            </button>
          </div>
        </div>

        <!-- Recherche assistée : le modèle remplace le catalogue le temps de
             la question (les filtres classiques n'ont pas la même sémantique). -->
        <AiResults v-if="aiPanel" />

        <!--
          La page reste **montée** quand le panneau est ouvert : `v-show`, et
          surtout pas `v-if`. La démonter gelait la navigation — l'URL changeait,
          la page non — parce que Nuxt lit la route du layout à travers un proxy
          qui ne se rafraîchit qu'à son rendu, et que ce rendu suit la page.
        -->
        <div v-show="!aiPanel" class="page">
          <slot />
        </div>

        <!-- Voile de dépôt : `pointer-events: none`, sinon il intercepterait
             les `dragover`/`drop` et le dépôt n'aboutirait jamais. -->
        <div v-if="dragging" class="drop__veil">
          <p class="drop__hint">{{ $t('upload.dropHere') }}</p>
          <p class="drop__where">
            {{ uploadFolder ? $t('upload.into', { folder: uploadFolder }) : $t('upload.atRoot') }}
          </p>
        </div>
      </template>
    </UDashboardPanel>
  </UDashboardGroup>

  <!-- Renommage : une seule fenêtre pour toutes les cartes (voir `useRename`),
       déclenchée par le menu contextuel d'un fichier ou d'un dossier. -->
  <RenameDialog />

  <!-- Suppression : même principe, avec confirmation (voir `useDelete`). -->
  <DeleteDialog />

  <!-- Déplacement : destination à choisir (la barre de sélection ouvre cette
       fenêtre ; le glisser-déposer sur un dossier passe à côté, voir `useMove`). -->
  <MoveDialog />

  <!-- Menu contextuel du **fond** de page (clic droit dans le vide) : il crée un
       dossier dans la page courante. Téléporté dans le `body`, comme ceux des
       cartes. -->
  <CardMenu
    :open="pageMenu.open"
    :x="pageMenu.x"
    :y="pageMenu.y"
    :items="pageMenuItems"
    :label="$t('newFolder.title')"
    @select="onPageMenuSelect"
    @close="pageMenu.open = false"
  />

  <!-- Nouveau dossier : la fenêtre ouverte par ce menu (voir `useNewFolder`). -->
  <NewFolderDialog />
</template>
