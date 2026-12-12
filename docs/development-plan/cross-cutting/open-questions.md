[← Development plan](../README.md)

# Engineering questions of releases 0.2.0 to 0.4.0

The register of the engineering choices that the [owner's draft](../../product/archived/draft-release-0.2.0-0.4.0.txt) of 2026-12-09 leaves
open. The questions of what the product is and does are in the [product register](../../product/open-questions.md) (Q9–Q35); these are how it
is built. Each question is answered with the owner in the design record of the task it names, and is deleted from here when that record is
accepted: the record keeps the answer and its reasoning, the [stack file](../../engineering/stack.md) the result.

Every row gives the options and a suggestion, which the owner may overrule; the suggestion weighs the hosting of 0.1.0, a VM of 1 GB of memory.

| Id | Question | Options and suggestion | Answered by |
| -- | -------- | ---------------------- | ----------- |
| T11 | The admin area: in the one Next.js app, or a separate app on a subdomain (and repository) | Suggested: in the one app, under its own route and layout, guarded by the API's permissions; moving it to a subdomain later is a routing change. **Answered by the owner (2026-12-10):** in the one app, under its own route and layout. | [9.7](../phases/phase-9-service-design/9.7.md) |
| T13 | Users' Telegram tokens and keys | A token is **encrypted**, not hashed as the draft says: a hash cannot be turned back into the token that calls Telegram. Options: an authenticated cipher (AES-256-GCM) with a key from the environment and a key id for rotation, or AWS KMS (envelope encryption; its free tier covers the requests of a few users). Suggested: AES-256-GCM with the key in the environment, KMS later. **Answered by the owner (2026-12-10):** the users' Telegram tokens and API keys are stored with a hybrid post-quantum scheme (HPKE-style: X25519 and ML-KEM-768 wrap a fresh key, AES-256-GCM encrypts the value), one key pair for the runner role: the API holds only the public key, checks a token when it is saved and keeps a masked hint, and only the runners decrypt. Each value carries a format version, an algorithm id and a key id; one port (`SecretCipher`) encrypts and decrypts; the private key has an offline backup. Connections use hybrid post-quantum key exchange where the other side supports it (Caddy's X25519MLKEM768, Node.js on OpenSSL 3.5 or later, SSH's mlkem768x25519-sha256), no new RSA keys, and record 0008 keeps an inventory of the algorithms in use (Cognito's RSA-signed tokens and the certificates listed for review in early 2027). No KMS for now. The scheme adds about 2–3 SP to the tasks that store secrets. | [9.8](../phases/phase-9-service-design/9.8.md) |
| T15 | The channel of live notifications | Socket.IO through Nest.js's gateways (rooms, reconnects, a fallback), plain WebSocket, or server-sent events (one way, simplest through a proxy). Suggested: Socket.IO. **Answered by the owner (2026-12-10):** Socket.IO through Nest.js's gateways. | [9.7](../phases/phase-9-service-design/9.7.md) |
