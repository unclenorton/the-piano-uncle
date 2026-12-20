import { app, BrowserWindow, dialog, ipcMain, protocol, session, net } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import Sqlite from 'better-sqlite3'
import { z } from 'zod'
import { library, initial, meta } from '../src/model'
import { guidance, importId, mappingRule } from '../src/guidance'
import { providerHandlers } from './provider'
const root = 'studio://local/'
// Electron 41 on macOS also reports ordinary requestMIDIAccess({ sysex: false })
// as midiSysex. Limit both names to the exact top-level bundled document.
function allowsMidi(
  page: string | undefined,
  permission: string,
  details: { isMainFrame: boolean; requestingUrl?: string },
) {
  return (
    (permission === 'midi' || permission === 'midiSysex') &&
    page === root &&
    details.isMainFrame &&
    details.requestingUrl === root
  )
}
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'studio',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      codeCache: true,
    },
  },
])
function storage() {
  const db = new Sqlite(path.join(app.getPath('userData'), 'studio.sqlite'))
  db.pragma('foreign_keys = ON')
  db.exec(
    'CREATE TABLE IF NOT EXISTS library (id INTEGER PRIMARY KEY, data TEXT); CREATE TABLE IF NOT EXISTS songs (id TEXT PRIMARY KEY, meta TEXT, midi BLOB)',
  )
  db.exec(`CREATE TABLE IF NOT EXISTS guidance (
    song TEXT REFERENCES songs(id) ON DELETE CASCADE,
    mapping TEXT NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY(song, mapping))`)
  const saveGuidance = (id: unknown, value: unknown) => {
    const g = guidance.parse(value)
    db.prepare('INSERT OR REPLACE INTO guidance VALUES (?,?,?)').run(
      importId.parse(id),
      g.mapping,
      JSON.stringify(g),
    )
  }
  const readGuidance = (id: unknown, mapping: unknown) => {
    const row = db
      .prepare('SELECT data FROM guidance WHERE song=? AND mapping=?')
      .get(importId.parse(id), mappingRule.parse(mapping)) as { data: string } | undefined
    return row && guidance.parse(JSON.parse(row.data))
  }
  const allGuidance = (id: string) =>
    (db.prepare('SELECT data FROM guidance WHERE song=?').all(id) as { data: string }[]).map((r) =>
      guidance.parse(JSON.parse(r.data)),
    )
  const load = () => {
    const row = db.prepare('SELECT data FROM library WHERE id=1').get() as
      { data: string } | undefined
    const imports = (
      db.prepare('SELECT meta FROM songs ORDER BY rowid DESC').all() as { meta: string }[]
    ).map((s) => meta.parse(JSON.parse(s.meta)))
    return { data: row ? library.parse(JSON.parse(row.data)) : initial, imports }
  }
  const save = (data: unknown) => {
    db.prepare('INSERT OR REPLACE INTO library VALUES (1,?)').run(
      JSON.stringify(library.parse(data)),
    )
  }
  const add = (item: unknown, file: Uint8Array) => {
    const song = meta.parse(item)
    if (
      !(file instanceof Uint8Array) ||
      file.length > 16 * 1024 * 1024 ||
      Buffer.from(file.subarray(0, 4)).toString() !== 'MThd' ||
      song.id !== 'm-' + createHash('sha256').update(file).digest('hex')
    )
      throw Error('Invalid MIDI data')
    db.prepare('INSERT OR IGNORE INTO songs VALUES (?,?,?)').run(
      song.id,
      JSON.stringify(song),
      file,
    )
  }
  const read = (id: string) =>
    (db.prepare('SELECT midi FROM songs WHERE id=?').get(id) as { midi: Buffer }).midi
  const filters = [{ name: 'Piano Uncle backup', extensions: ['json'] }]
  const handlers: Record<string, (...args: any[]) => unknown> = {
    ...providerHandlers(db),
    load,
    save,
    read,
    add,
    guidance: readGuidance,
    saveGuidance,
    remove: (id: string) => {
      db.prepare('DELETE FROM songs WHERE id=?').run(id)
    },
    backup: async () => {
      const { filePath } = await dialog.showSaveDialog({ filters, defaultPath: 'Piano Uncle.json' })
      if (!filePath) return false
      const { data, imports } = load()
      await writeFile(
        filePath,
        JSON.stringify({
          version: 1,
          data,
          files: imports.map((song) => ({
            song,
            bytes: read(song.id).toString('base64'),
            guidance: allGuidance(song.id),
          })),
        }),
      )
      return true
    },
    restore: async () => {
      const { filePaths } = await dialog.showOpenDialog({ filters, properties: ['openFile'] })
      if (!filePaths[0]) return false
      const b = z
        .object({
          version: z.literal(1),
          data: library,
          files: z.array(
            z.object({ song: meta, bytes: z.string(), guidance: z.array(guidance).default([]) }),
          ),
        })
        .parse(JSON.parse(await readFile(filePaths[0], 'utf8')))
      const { response } = await dialog.showMessageBox({
        message: 'Replace your library and practice history with this backup?',
        buttons: ['Cancel', 'Restore'],
        defaultId: 0,
        cancelId: 0,
      })
      if (response !== 1) return false
      db.transaction(() => {
        db.exec('DELETE FROM songs')
        save(b.data)
        for (const f of b.files.reverse()) {
          add(f.song, Buffer.from(f.bytes, 'base64'))
          for (const g of f.guidance) saveGuidance(f.song.id, g)
        }
      })()
      return true
    },
  }
  for (const [key, handle] of Object.entries(handlers))
    ipcMain.handle(key, (event, ...args) => {
      if (event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== root)
        throw Error('Invalid origin')
      return handle(...args)
    })
  // A window can disappear before an asynchronous invoke finishes on quit.
  ipcMain.on('checkpoint', (event, data) => {
    if (!event.senderFrame?.url.startsWith(root)) {
      event.returnValue = false
      return
    }
    try {
      save(data)
      event.returnValue = true
    } catch {
      event.returnValue = false
    }
  })
  ipcMain.on('fullscreen', (event) => {
    const w = BrowserWindow.fromWebContents(event.sender)
    if (w) w.setFullScreen(!w.isFullScreen())
  })
  app.on('will-quit', () => db.close())
}
function open() {
  const win = new BrowserWindow({
    width: 1290,
    height: 850,
    minWidth: 1020,
    minHeight: 690,
    backgroundColor: '#faf9f6',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 21, y: 19 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== root) e.preventDefault()
  })
  void win.loadURL(root)
}
app.whenReady().then(() => {
  protocol.handle('studio', (req) => {
    const url = new URL(req.url)
    const dir = path.join(__dirname, 'ui')
    const file = path.resolve(
      dir,
      '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname),
    )
    if (url.host !== 'local' || !file.startsWith(dir + path.sep))
      return new Response(null, { status: 403 })
    return net.fetch(pathToFileURL(file).href)
  })
  const s = session.defaultSession
  s.setPermissionCheckHandler((web, permission, _origin, details) =>
    allowsMidi(web?.getURL(), permission, details),
  )
  s.setPermissionRequestHandler((web, permission, done, details) =>
    done(allowsMidi(web.getURL(), permission, details)),
  )
  storage()
  open()
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) open()
  })
})
app.on('window-all-closed', () => app.quit())
