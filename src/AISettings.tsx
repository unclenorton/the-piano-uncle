import { useEffect, useState } from 'react'
import { loopback, provider, type Provider } from './ai'

export function AISettings() {
  const [config, setConfig] = useState<Provider>()
  const [url, setUrl] = useState('')
  const [model, setModel] = useState('')
  const [message, say] = useState('')
  const [busy, setBusy] = useState(true)
  function show(value?: Provider) {
    setConfig(value)
    setUrl(value?.url ?? '')
    setModel(value?.model ?? '')
  }
  useEffect(() => {
    void window.piano
      .aiSettings()
      .then(show)
      .catch(() => say('Could not read AI settings.'))
      .finally(() => setBusy(false))
  }, [])
  async function save(key: string | null) {
    const checked = provider.safeParse({ url, model })
    if (key !== null) {
      if (!checked.success) {
        say('Enter a model and an HTTPS base URL. HTTP is allowed on localhost.')
        return
      }
      const base = checked.data.url
      if (!key && !(config?.url === base && config.hasKey) && !loopback(new URL(base))) {
        say('Enter an API key for this endpoint.')
        return
      }
    }
    setBusy(true)
    try {
      show(await window.piano.configureAI(key === null ? null : { url, model, key }))
      say(
        key === null
          ? 'AI disabled and credential removed.'
          : 'AI settings saved. Each review requires confirmation.',
      )
    } catch {
      say('Could not save AI settings. Check the endpoint and Keychain access.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section>
      <h2>AI · Smart Import</h2>
      <p>
        Optional. Use an OpenAI-compatible Chat Completions provider. Enter the base URL including
        its version path. Each review asks before sending passages and may incur provider charges.
      </p>
      <form
        className="aiForm"
        onSubmit={(e) => {
          e.preventDefault()
          const field = e.currentTarget.elements.namedItem('key') as HTMLInputElement
          void save(field.value.trim())
          field.value = ''
        }}
      >
        <label>
          API base URL
          <input
            type="url"
            value={url}
            placeholder="https://api.openai.com/v1"
            required
            onChange={(e) => setUrl(e.target.value)}
            disabled={busy}
          />
        </label>
        <label>
          Model
          <input
            value={model}
            placeholder="Model ID"
            required
            onChange={(e) => setModel(e.target.value)}
            disabled={busy}
          />
        </label>
        <label>
          API key
          <input
            name="key"
            type="password"
            autoComplete="off"
            placeholder={
              config?.hasKey && config.url === url
                ? 'Saved · leave blank to keep'
                : 'Optional for localhost'
            }
            disabled={busy}
          />
        </label>
        <div className="flex gap-4 mt-4 items-center">
          <button className="primary" disabled={busy}>
            Save AI settings
          </button>
          {config && (
            <button type="button" className="danger" disabled={busy} onClick={() => save(null)}>
              Disable AI and forget key
            </button>
          )}
        </div>
        <p aria-live="polite">
          {message || (!config ? 'AI is disabled.' : 'Only Smart Import can request an AI review.')}
        </p>
      </form>
    </section>
  )
}
