import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const read = (path) => readFile(new URL('../' + path, import.meta.url))
const apps = [
  ['life', 'Umeed-of-Life.apk'],
  ['marketplace', 'Umeed-Marketplace.apk'],
]

for (const [app, apk] of apps) {
  test(app + ' install page points to a separate standalone login and a signed Android package', async () => {
    const assets = 'public/mobile/' + app + '/'
    const [manifest, page, pkg] = await Promise.all([
      read(assets + 'app.webmanifest'),
      read('apps/' + app + '/index.html'),
      read(assets + apk),
    ])
    const m = JSON.parse(manifest)
    assert.equal(m.scope, '/apps/' + app + '/')
    assert.equal(m.id, m.scope)
    assert.equal(m.start_url, m.scope + 'login')
    assert.equal(m.display, 'standalone')
    assert.ok(page.includes('href="/mobile/' + app + '/app.webmanifest"'))
    assert.ok(page.includes('href="/mobile/' + app + '/icon-180.png"'))
    for (const size of [180, 192, 512]) {
      const icon = await read(assets + 'icon-' + size + '.png')
      assert.equal(icon.readUInt32BE(16), size)
      assert.equal(icon.readUInt32BE(20), size)
    }
    // The Android build also runs apksigner verify and zipalign.
    assert.ok(pkg.includes('AndroidManifest.xml'))
    assert.ok(pkg.includes('classes.dex'))
    assert.ok(pkg.includes('APK Sig Block 42'))
  })
}
