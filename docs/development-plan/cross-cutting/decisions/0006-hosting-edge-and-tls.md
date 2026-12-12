[← Design records](./README.md)

# 0006 — Hosting, edge and TLS: an Ampere VM of Oracle's free tier, Caddy with Let's Encrypt, compose files for Podman and Docker, and Terraform

**Status:** proposed · **Date:** 2026-12-12 · **Deciders:** the owner (accepts); written by the worker of step 1 of flow 2

## Context

The first version runs one process on an AMD micro VM of 1 GB in Oracle's `eu-milan-1`, under rootless Podman, with no open port but SSH
([deployment guide](../../../operations/deployment.md)). The service adds a web app, an API, a runner and a queue, a public website over HTTPS
on a domain, Cognito's callback addresses on that domain, files such as avatars, and a development environment on a VM of its own (Q33). The
database is managed outside Oracle (record 0003, [9.3](../../phases/phase-9-service-design/9.3.md)); the queue is Valkey on the VM (record 0004,
[9.4](../../phases/phase-9-service-design/9.4.md)).

The owner answered on 2026-12-10 and 2026-12-11:

- **T8:** Caddy with Let's Encrypt for both domains, its certificates on a persistent volume; ngrok only for local webhooks; the app relies on
  nothing of Caddy's own, so the proxy stays replaceable.
- **T9:** the database never on the backend's VM; the VM an Ampere shape of Always Free; production and development each on their own VM, the
  Ampere allowance (4 OCPU and 24 GB in all) split 3 OCPU and 18 GB for production, 1 OCPU and 6 GB for development; production's shape tried
  down to 4 GB, then 2 GB, then the two AMD micro VMs of 1 GB (a separate allowance); 2 GB expected to hold the web app, the API, the runner and
  the queue for about 50 users, with the images built in CI, never on the VM; the micro VM of 0.1.0 runs 0.1.0 until the service replaces it,
  then is development's fallback.
- **T14:** Terraform, written so that OpenTofu can replace it: no feature of HCP Terraform, the state in Oracle's Object Storage, each change
  planned and confirmed by the owner.
- **T16:** Oracle's Object Storage behind a `FileStorage` port on its S3-compatible interface; the store keeps object keys, never addresses; the
  files served from the service's own domain.
- **Q34:** a free `eu.org` domain for the long term (applied for; approval by hand takes weeks to months), a free `pp.ua` domain, registered with
  the owner's Ukrainian phone number, until it is granted; a bought `.com` only if both fail.
- **T17 is open:** how production and development both run when the region has no Ampere capacity (below).

## Options

**The edge (T8)**

1. **Nginx and certbot** — known; two pieces to configure and renew.
2. **Caddy** — certificates issued and renewed by itself, HTTP/2 and HTTP/3, post-quantum key exchange by default; one small binary.
3. **ngrok** — no open port and a free static domain, but its free plan shows a warning page to browsers, and its agent must run always: for
   local webhooks only.

**The infrastructure as code (T14)**

1. **Terraform or OpenTofu** — one tool for AWS and Oracle Cloud, a plan to confirm before each change.
2. **The AWS CDK** — AWS only.
3. **Scripts** like `deploy/provision-oci.mjs` of 0.1.0 — no state, every resource found by its name; grows hard with Cognito and SES.

**The files (T16)**

1. **Oracle's Object Storage** — 20 GB in the Always Free tier, an S3-compatible interface.
2. **Amazon S3** — free for 12 months only.
3. **The VM's disk** — no outside service; lost with the VM, and not shared by two VMs.

## Decision

Caddy (T8, option 2), Terraform written for OpenTofu too (T14, option 1), Oracle's Object Storage (T16, option 1), on Ampere VMs of the free
tier (T9). T17 stays open: the record carries its options and a suggestion, and is accepted with the owner's answer to it.

### Where each part runs

| Part | Production | Development (record 0011, [19.1](../../phases/phase-19-environments-and-domains/19.1.md)) |
| ---- | ---------- | ----------- |
| Caddy, the web app, the API, the runner, Valkey | containers on production's Ampere VM | containers on development's Ampere VM |
| The database | Neon's default branch, Frankfurt (record 0003) | Neon's `development` branch |
| Files | a bucket of Oracle's Object Storage | a bucket of its own |
| The user pool and the email sender | Cognito and SES in AWS's `eu-central-1` (Frankfurt, beside the database) (record 0005, [9.5](../../phases/phase-9-service-design/9.5.md)) | a pool of its own, SES in its sandbox |
| The analytics, and from 0.3.0 the error tracker | their free clouds | none |

Oracle's Always Free compute exists only in the account's **home region**, `eu-milan-1`, so the VMs are made there.

### The capacity

| Process | Memory it is given | Notes |
| ------- | ------------------ | ----- |
| Caddy | 64 MB | |
| The web app (Next.js, standalone) | 384 MB | |
| The API | 384 MB | |
| The runner | 512 MB | the three stages; the writing stage holds a run's candidates |
| Valkey | 128 MB of data, 192 MB in all | record 0004 |
| The system and Podman | about 400 MB | |
| **In all** | **about 1.9 GB** | each container has its memory limit, so one cannot starve the others |

- Production's shape is tried in this order: **3 OCPU and 18 GB** (its share), then 4 GB, then 2 GB; development's 1 OCPU and 6 GB. With 2 GB the
  limits above hold about 50 users, as the owner expects; with more, the runner's limit and its concurrency grow first.
- With the two AMD micro VMs as production's last fallback, the processes split across them (Caddy, the web app and the API on one; the runner
  and Valkey on the other, reached over the private subnet), which is T17's option 3.
- The images are built in CI for **both `arm64` and `amd64`** (the Ampere and the AMD shapes), pushed to GitHub's container registry, and
  pulled by digest; nothing is built on a VM.
- "A resource near its limit" (the VM's memory or disk) is read on the VM by a small check of the deployment, which tells the API; the
  admins are notified.

### The edge

- **Caddy** is the only process with public ports: **80** (sent on to HTTPS) and **443** (TCP, and UDP for HTTP/3). It routes `/api/*` (the
  WebSocket of the notifications included) to the API and everything else to the web app; the API, the runner and Valkey have no public port.
- **Certificates:** Caddy's automatic HTTPS with **Let's Encrypt** (HTTP-01), for the production domain, its `www`, and development's
  subdomain on its own VM; renewed by Caddy, kept in its data directory on a **persistent volume**, so a restart does not ask for them again
  (and Let's Encrypt's limits are not spent). A renewal that fails is an admin notification.
- **TLS:** Caddy's defaults, which offer **X25519MLKEM768**; the configuration does not narrow the curves (record 0008, [9.8](../../phases/phase-9-service-design/9.8.md)).
  HSTS once the domain is final.
- The app relies on nothing of Caddy's own: the routes and the headers are plain HTTP, so Nginx could take its place with its own
  configuration.
- **ngrok** serves only the owner's machine, to receive a provider's webhooks (the payment gateway's, from 0.3.0) during development.

### The domain

- Production starts on the free **`pp.ua`** domain, and moves to the **`eu.org`** one when it is granted; development is a subdomain (`dev.`)
  of the same domain (Q33, record 0011).
- The records the service needs: `A` of the domain, `www` and `dev` to the VMs' reserved IPs; the custom domain of the Cognito pool (`auth.`,
  whose certificate AWS requires in ACM's `us-east-1`, validated by DNS); SES's DKIM, SPF and MAIL FROM records; Google Search Console's `TXT`.
  They are kept where each domain's delegation allows; Terraform manages them where that DNS host has a provider, and the guide lists them
  otherwise.
- **The move from one domain to the other** is a checklist in the deployment guide: the new records, Caddy's site address (new certificates
  are issued by themselves), Cognito's callback and sign-out addresses and its custom domain, SES's identity, the links of the website and the
  emails, the sitemap and Search Console; the old domain redirects to the new one for a year.

### Containers under Podman and Docker

- One `compose.yaml` per environment's set of services (and one for the owner's machine with PostgreSQL), using only what both `podman
  compose` and `docker compose` read: images by digest, named volumes, a private network, per-service environment files, memory limits,
  health checks and `restart: unless-stopped`; nothing of one runtime's own.
- On the VMs rootless **Podman**, as in 0.1.0, kept up by a systemd user service that starts the compose set at boot; Docker is the
  alternative with the same files ([10.6](../../phases/phase-10-service-foundation/10.6.md)).
- Persistent volumes: Caddy's data, Valkey's append-only file. The rest is stateless and is replaced on every deployment.
- The environment files are written on the VM by the deployment from the secrets of the GitHub environment, as 0.1.0's are; the runners'
  private key (record 0008) is a file of the runner's environment only.

### Files (T16)

- One bucket per environment in Oracle's Object Storage, private, reached through its **S3-compatible** interface with a customer secret key
  of a user whose policy covers that bucket only, behind the `FileStorage` port.
- The store keeps an object's **key** only. The files are served from the service's own domain: the API answers `/api/files/<key>` from the
  bucket with long cache headers, so another storage is new credentials and one copy of the objects.
- The nightly dump of the database (record 0003) goes to a bucket of its own, with a lifecycle rule that deletes it after 30 days.

### The infrastructure as code (T14)

- **Terraform**, with only what OpenTofu also has: the `oci` and `aws` providers, no HCP Terraform, no feature newer than OpenTofu supports.
- **The state** in a bucket of Oracle's Object Storage through the `s3` backend (with its endpoint set to Oracle's S3-compatible address),
  which both tools read; it is versioned, and only the owner applies.
- **What it makes:** in Oracle, the network (a VCN, its subnets, the security lists with 22, 80 and 443), the VMs (Always Free shapes only:
  a variable check refuses any other), their reserved IPs, the buckets and their policies, and a budget alert at 1 USD; in AWS, the Cognito
  pools, clients, domains and triggers, SES's identities and its configuration set, the ACM certificate of the pool's domain, and an IAM user
  per environment for the API with only the calls it makes. Neon, the analytics and the DNS hosts without a provider are set by hand, and the
  guide lists them.
- **Every change** is `terraform plan` shown to the owner, then `apply` after the owner confirms, as phase 7 made the VM.
- `deploy/provision-oci.mjs` of 0.1.0 stays for the micro VM of 0.1.0 until it is retired; nothing new is added to it.

### T17: production and development without Ampere capacity (open)

When `eu-milan-1` has no Ampere capacity, the two AMD micro VMs (1 GB and 1/8 of a core each) cannot hold a whole environment each. The options
of the register:

1. **Upgrade the Oracle account to Pay As You Go,** which keeps the Always Free resources free and is widely reported to make Ampere easier to
   get; guarded by the budget alert, Terraform making free shapes only, and no paid service turned on.
2. **A scheduled CI job** that retries making the Ampere VM until there is capacity.
3. **As the last fallback, the work split across free services:** the web app on Cloudflare Workers' free plan (which allows commercial use,
   unlike Vercel's), production's API, Caddy, runner and Valkey on the two AMD micros, development's on Google Cloud's free e2-micro, the
   database on Neon.

The suggestion of the register is (1) and (2) now, (3) written down as the fallback. The record is accepted with the owner's choice, and the
capacity's table above changes only if (3) is taken.

## Consequences

- **Easier:** one proxy that keeps its own certificates; one set of compose files for both runtimes; the cloud resources reviewed as a plan
  before any change; images that run on both shapes.
- **Harder:** the VMs are the service's single points of failure (no second host for production); a domain move touches five places, which
  the checklist holds; Terraform's state is one more secret to keep.
- **Risks:** [R7](../risk-register.md) and [R14](../risk-register.md): no Ampere capacity, or the account reclaimed; T17 decides the answer.
  A domain refused or withdrawn: the bought `.com` of Q34.
- **Done by:** the compose files ([10.6](../../phases/phase-10-service-foundation/10.6.md)), the capacity ([16.1](../../phases/phase-16-service-hosting/16.1.md)),
  HTTPS ([16.2](../../phases/phase-16-service-hosting/16.2.md)), the deployment ([16.3](../../phases/phase-16-service-hosting/16.3.md)), the backups
  and the watch ([16.4](../../phases/phase-16-service-hosting/16.4.md)), the development environment (phase 19).
- The [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling) and the [deployment guide](../../../operations/deployment.md) name the hosting.

## Cited by

The tasks above, [R7](../risk-register.md), [R14](../risk-register.md), the [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling), the [deployment guide](../../../operations/deployment.md).
