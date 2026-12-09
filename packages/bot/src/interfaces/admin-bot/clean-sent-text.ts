import type { Api } from 'grammy'

import type { CleanSecrets } from '../../domain/secrets'

/** Every text the admin bot sends through `api` is cleaned of secrets first (I-25): an error it shows may hold one. */
export function cleanSentText(api: Api, clean: CleanSecrets): void {
  api.config.use((previous, method, payload, signal) => {
    const sent =
      'text' in payload && typeof payload.text === 'string' ? { ...payload, text: clean(payload.text) } : payload
    return previous(method, sent, signal)
  })
}
