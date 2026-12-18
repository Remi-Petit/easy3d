/**
 * Déplacement dans le catalogue (glisser-déposer, barre de sélection).
 *
 * Logique **pure**, testable sans DOM ni backend : ce qui peut être déplacé où,
 * et la charge utile d'un glisser interne.
 */
import type { ModelsResponse } from '~/composables/useModels'
import { basename } from '~/utils/format'
import { parentOf } from '~/utils/folders'

/**
 * Type MIME privé d'un glisser **interne** (déplacement d'un élément du
 * catalogue).
 *
 * Il distingue notre glisser d'un fichier venu du bureau (types `Files`, géré
 * par la zone d'envoi du layout) : sans ça, déposer une carte sur une carte
 * déclencherait l'envoi de fichiers.
 */
export const MOVE_MIME = 'application/x-easy3d-move'

/** Charge utile d'un glisser interne : les chemins relatifs emportés. */
export function encodeMovePayload(paths: string[]): string {
  return JSON.stringify(paths)
}

/** Relit la charge utile d'un glisser interne (tolère un contenu étranger). */
export function parseMovePayload(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((path): path is string => typeof path === 'string' && path.length > 0)
  } catch {
    return []
  }
}

/** Chemin relatif de destination d'un déplacement (le nom est conservé). */
export function destinationRel(rel: string, folder: string): string {
  return folder ? `${folder}/${basename(rel)}` : basename(rel)
}

/**
 * `true` si `rel` peut être déplacé dans `folder` (vide = racine).
 *
 * Trois refus : déjà dans ce dossier (sans effet), dossier dans lui-même, et
 * dossier dans un de ses descendants.
 */
export function canMoveTo(rel: string, folder: string): boolean {
  if (!rel) return false
  // Déjà à cet endroit : il n'y a rien à déplacer.
  if (parentOf(rel) === folder) return false
  // Un dossier ne peut pas être rangé dans lui-même ni dans un de ses descendants.
  if (folder === rel || folder.startsWith(`${rel}/`)) return false
  return true
}

/** Chemins effectivement déplaçables vers `folder`, sans doublons. */
export function movableTo(paths: string[], folder: string): string[] {
  return [...new Set(paths)].filter((rel) => canMoveTo(rel, folder))
}

/** Un dossier proposé comme destination : `rel` vide = racine du catalogue. */
export interface FolderOption {
  rel: string
  /** Dernier segment du chemin (vide pour la racine). */
  label: string
  /** Profondeur d'indentation (0 pour la racine). */
  depth: number
}

/**
 * Dossiers du catalogue, à plat et triés par chemin — racine en tête.
 *
 * Le dialogue de déplacement n'ouvre pas de WebSocket pour ça : il lit une
 * réponse `/api/models` ponctuelle et en extrait cette liste.
 */
export function folderOptions(models: Pick<ModelsResponse, 'folders'>): FolderOption[] {
  const nested: FolderOption[] = []
  for (const folder of Object.values(models.folders)) {
    nested.push({ rel: folder.name, label: folder.name, depth: 1 })
    for (const sub of folder.subfolders ?? []) {
      nested.push({
        rel: sub.rel,
        label: sub.name,
        depth: sub.rel.split('/').length,
      })
    }
  }
  nested.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))
  return [{ rel: '', label: '', depth: 0 }, ...nested]
}
