const savedScreens = new Map([[6, 8], [26, 28], [27, 29], [30, 31]])
const storageKey = 'pldhe:v4:sample-drafts'

export function routeFor(language, page) {
  return '/' + language + '/' + page
}

export function readRoute() {
  const match = window.location.hash.match(/^#\/(en|ur)\/(\d{1,2})$/)
  if (!match || Number(match[2]) > 35) return { language: 'en', page: 32 }
  return { language: match[1], page: Number(match[2]) }
}

export function savedDrafts() {
  try {
    const drafts = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(drafts) ? drafts.filter(id => [8, 28, 29, 31].includes(id)) : []
  } catch {
    return []
  }
}

export function saveDraft(page) {
  const id = savedScreens.get(page)
  if (id === undefined) return null
  const drafts = [...new Set([...savedDrafts(), id])]
  try {
    localStorage.setItem(storageKey, JSON.stringify(drafts))
    return drafts
  } catch {
    return false
  }
}
