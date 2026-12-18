import { describe, expect, it } from 'vitest'
import {
  canMoveTo,
  destinationRel,
  encodeMovePayload,
  folderOptions,
  movableTo,
  parseMovePayload,
} from '~/utils/move'

describe('charge utile du glisser interne', () => {
  it('relit ce qu’elle a encodé', () => {
    const paths = ['Maison/piece.stl', 'DemaAuto']
    expect(parseMovePayload(encodeMovePayload(paths))).toEqual(paths)
  })

  it('tolère un contenu étranger', () => {
    expect(parseMovePayload('')).toEqual([])
    expect(parseMovePayload('pas du json')).toEqual([])
    expect(parseMovePayload('{"a":1}')).toEqual([])
    expect(parseMovePayload('[1,"x",null,""]')).toEqual(['x'])
  })
})

describe('destinationRel', () => {
  it('garde le nom et change le dossier', () => {
    expect(destinationRel('Maison/Toit/piece.stl', 'Grenier')).toBe('Grenier/piece.stl')
    expect(destinationRel('piece.stl', '')).toBe('piece.stl')
    expect(destinationRel('Maison/piece.stl', '')).toBe('piece.stl')
  })
})

describe('canMoveTo', () => {
  it('accepte un fichier vers un autre dossier ou vers la racine', () => {
    expect(canMoveTo('Maison/piece.stl', 'Grenier')).toBe(true)
    expect(canMoveTo('Maison/piece.stl', '')).toBe(true)
    expect(canMoveTo('piece.stl', 'Maison')).toBe(true)
  })

  it('refuse un déplacement sans effet', () => {
    expect(canMoveTo('Maison/piece.stl', 'Maison')).toBe(false)
    expect(canMoveTo('piece.stl', '')).toBe(false)
  })

  it('refuse de ranger un dossier dans lui-même ou ses descendants', () => {
    expect(canMoveTo('Maison', 'Maison')).toBe(false)
    expect(canMoveTo('Maison', 'Maison/Toit')).toBe(false)
    expect(canMoveTo('Maison', 'Maison/Toit/pieces')).toBe(false)
    // Un dossier de nom voisin n'est pas un descendant.
    expect(canMoveTo('Maison', 'Maison2')).toBe(true)
    expect(canMoveTo('Maison', 'Grenier')).toBe(true)
  })
})

describe('movableTo', () => {
  it('filtre les sans-effet, dédoublonne et laisse les valides', () => {
    expect(
      movableTo(['Maison/piece.stl', 'Maison/vis.stl', 'Maison', 'DemaAuto'], 'Maison'),
    ).toEqual(['DemaAuto'])
    expect(movableTo(['a.stl', 'a.stl', 'b.stl'], 'Grenier')).toEqual(['a.stl', 'b.stl'])
  })

  it('ne renvoie rien si tout est invalide', () => {
    expect(movableTo(['Maison'], 'Maison/Toit')).toEqual([])
  })
})

describe('folderOptions', () => {
  it('met la racine en tête, puis les dossiers triés avec leur profondeur', () => {
    const options = folderOptions({
      folders: {
        Maison: {
          name: 'Maison',
          count: 1,
          modified: null,
          files: [],
          subfolders: [{ rel: 'Maison/Toit', name: 'Toit', count: 0, modified: null }],
        },
        DemaAuto: { name: 'DemaAuto', count: 2, modified: null, files: [] },
      },
    })
    expect(options).toEqual([
      { rel: '', label: '', depth: 0 },
      { rel: 'DemaAuto', label: 'DemaAuto', depth: 1 },
      { rel: 'Maison', label: 'Maison', depth: 1 },
      { rel: 'Maison/Toit', label: 'Toit', depth: 2 },
    ])
  })
})
