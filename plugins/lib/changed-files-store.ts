import * as path from "path"

export type ChangeType = "added" | "modified" | "deleted"

const changes = new Map<string, ChangeType>()
let worktreeRoot = ""

export function initStore(worktree: string): void {
  const nextRoot = worktree || process.cwd()
  if (nextRoot !== worktreeRoot) {
    changes.clear()
  }
  worktreeRoot = nextRoot
}

function toRelative(p: string): string {
  if (!p) return ""
  const normalized = path.normalize(p)
  if (path.isAbsolute(normalized) && worktreeRoot) {
    const rel = path.relative(worktreeRoot, normalized)
    const firstSegment = rel.split(path.sep)[0]
    return path.isAbsolute(rel) || firstSegment === ".." ? normalized : rel
  }
  return normalized
}

export function recordChange(filePath: string, type: ChangeType): void {
  const rel = toRelative(filePath)
  if (!rel) return
  const existing = changes.get(rel)
  if (existing) {
    if (existing === "deleted") return
    if (existing === "added" && type === "modified") return
  }
  changes.set(rel, type)
}

export function getChanges(): Map<string, ChangeType> {
  return new Map(changes)
}

export function clearChanges(): void {
  changes.clear()
}

export type TreeNode = {
  name: string
  path: string
  changeType?: ChangeType
  children: TreeNode[]
}

function addToTree(children: TreeNode[], segs: string[], fullPath: string, changeType: ChangeType): void {
  if (segs.length === 0) return
  const [head, ...rest] = segs
  let child = children.find((c) => c.name === head)

  if (rest.length === 0) {
    if (child) {
      child.changeType = changeType
      child.path = fullPath
    } else {
      children.push({ name: head, path: fullPath, changeType, children: [] })
    }
    return
  }

  if (!child) {
    const fullSegs = fullPath.split(path.sep).filter(Boolean)
    const dirPath = fullSegs.slice(0, fullSegs.length - rest.length).join(path.sep)
    child = { name: head, path: dirPath, children: [] }
    children.push(child)
  }
  addToTree(child.children, rest, fullPath, changeType)
}

export function buildTree(filter?: ChangeType): TreeNode[] {
  const root: TreeNode[] = []
  for (const [relPath, changeType] of changes) {
    if (filter && changeType !== filter) continue
    const segs = relPath.split(path.sep).filter(Boolean)
    if (segs.length === 0) continue
    addToTree(root, segs, relPath, changeType)
  }

  function sortNodes(nodes: TreeNode[]): TreeNode[] {
    return [...nodes].sort((a, b) => {
      const aIsFile = a.changeType !== undefined
      const bIsFile = b.changeType !== undefined
      if (aIsFile !== bIsFile) return aIsFile ? 1 : -1
      return a.name.localeCompare(b.name)
    }).map((n) => ({ ...n, children: sortNodes(n.children) }))
  }
  return sortNodes(root)
}

export function getChangedPaths(filter?: ChangeType): Array<{ path: string; changeType: ChangeType }> {
  const list: Array<{ path: string; changeType: ChangeType }> = []
  for (const [p, t] of changes) {
    if (filter && t !== filter) continue
    list.push({ path: p, changeType: t })
  }
  list.sort((a, b) => a.path.localeCompare(b.path))
  return list
}

export function hasChanges(): boolean {
  return changes.size > 0
}
