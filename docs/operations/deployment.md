[← README](../../README.md)

# Deploying to the Oracle Cloud Always Free VM

How to run news-bot on one free virtual machine, against the hosted MongoDB, so that it survives a restart of the VM and is updated by one command. The process only
makes outgoing connections (Telegram, Tavily, Gemini, MongoDB); the VM needs no open port but SSH. Do the [setup guide](../../README.md#setting-up-the-bots-the-channels-and-the-admin-chat)
first: you need the tokens, the channel names, the admin chat id and the API keys.

**Status:** `0.1.0` runs on the owner's machine (`npm run start:development`); this guide belongs to release `0.2.0`, [phase 7](../development-plan/phases/phase-7-hosting/README.md) of the plan, which waits for Always Free capacity in the home region.

The files this guide uses are in [`deploy/`](../../deploy): `compose.yaml` (the container, its restart policy and the log rotation) `update.sh` (a deployment), and `provision-oci.mjs` with `prepare-vm.sh` (the VM created and prepared by an agent, [section 1a](#1a-the-vm-by-an-agent-through-the-oci-cli)).

## 1. The VM

1. In the Oracle Cloud console create an instance in your **home region** with an **Always Free** shape:
   - `VM.Standard.A1.Flex` (Ampere, ARM): 1 OCPU and 6 GB are plenty (the free tier allows up to 4 OCPU and 24 GB in all); or
   - `VM.Standard.E2.1.Micro` (AMD, 1 GB): it works for the process, but building the image there is slow and may run out of memory; add 2 GB of swap first.
   Image: Ubuntu 24.04 (Canonical). Both architectures are fine: the Dockerfile builds on the VM itself.
2. Give it your SSH public key, and keep the default network: only port 22 needs to be open in the security list.
3. Note the public IP of the instance. It is the address you let into MongoDB (step 4); make it a **reserved public IP** (Networking → Reserved public IPs →
   attach to the instance's VNIC), so that a restart of the VM never changes it.
4. Connect: `ssh ubuntu@<public ip>`. Then `sudo apt-get update && sudo apt-get -y upgrade`.

## 1a. The VM by an agent, through the OCI CLI

Instead of the console steps of section 1 (and the commands of sections 2 and 3), an agent can create and prepare the VM. You do three things once, and the agent never reads or enters your keys:

1. Create the Oracle Cloud account (choose the home region), install the [OCI CLI](https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm) and run `oci setup config`; upload the public API key it prints in the console (your profile → API keys). Prefer a user of its own whose policy covers one compartment only.
2. Create the SSH key pair: `ssh-keygen -t ed25519 -f ~/.ssh/news-bot-vm`.
3. Note the OCID of the compartment to use (the tenancy's root works).

Then the agent runs, from the repository root:

```bash
node deploy/provision-oci.mjs --compartment-id <ocid>           # the plan: reads only, lists what it would create, changes nothing
node deploy/provision-oci.mjs --compartment-id <ocid> --apply   # only after you read the plan and confirm it
deploy/prepare-vm.sh <public ip>                                # Docker, the sources, /opt/news-bot and its config folder (sections 2 and 3)
```

`provision-oci.mjs` creates a VCN, an internet gateway, a security list with port 22 only, a public subnet, a `VM.Standard.A1.Flex` instance (1 OCPU, 6 GB, Ubuntu 24.04) and a reserved public IP, each found by its `news-bot-*` name, so a second run creates nothing twice. It refuses a shape that is not Always Free, tries the other availability domains on an "Out of host capacity" answer (run it again later when all are full), and deletes nothing. Options: `--profile`, `--name`, `--ssh-public-key`, `--shape`, `--ocpus`, `--memory-gb`. It prints the OCIDs and the public IP, which are not secret: keep them in the task log. Then add the IP to the network access of MongoDB Atlas (section 4) and write the environment file (section 5). Oracle also publishes MCP servers ([github.com/oracle/mcp](https://github.com/oracle/mcp)) you may connect instead; the CLI needs no extra server. The script's tests run in CI (`npm run test:deploy`).

## 2. Docker

Install Docker Engine and the Compose plugin from Docker's repository ([instructions for Ubuntu](https://docs.docker.com/engine/install/ubuntu/)), then:

```bash
sudo systemctl enable --now docker      # Docker starts at boot, and with it every container whose restart policy asks for it
sudo usermod -aG docker "$USER"         # log out and in again afterwards
docker run --rm hello-world             # checks the installation
```

## 3. The sources

```bash
sudo mkdir -p /opt/news-bot/config && sudo chown -R "$USER": /opt/news-bot
git clone https://github.com/AndLD/news-bot.git ~/news-bot      # a private repository: use a read-only deploy key
cp ~/news-bot/packages/bot/config/*.json /opt/news-bot/config/  # the owner-edited files live outside the clone, so an update never overwrites them
```

## 4. The hosted MongoDB

In MongoDB Atlas (the free M0 cluster), *Network Access* → *Add IP Address* → the reserved public IP of the VM (not `0.0.0.0/0`). The connection string is
`MONGODB_URI`; a database user with read and write rights on the database of the connection string is enough. If the process cannot connect, the log names
`MongoServerSelectionError`: check this list first.

## 5. The environment file

The values of the hosted process are those of `.env.production` at the root of your local clone (Git ignores it; `.env.development` is the
one of your machine). Fill it from `.env.example` as the [setup guide](../../README.md#setting-up-the-bots-the-channels-and-the-admin-chat) says,
with the database `news-bot_prod` in `MONGODB_URI`, then copy it to the VM, where it is readable by you alone and never committed:

```bash
scp .env.production ubuntu@<public ip>:/opt/news-bot/news-bot.env      # from your local clone
ssh ubuntu@<public ip> chmod 600 /opt/news-bot/news-bot.env
```

No quotes around a value, one `KEY=value` per line. After a change, edit `.env.production` and copy it again, so the two never differ.
Leave the three `*_API_URL` variables and the four file variables (`*_FILE`) as they are: the files are the ones of `/opt/news-bot/config`, mounted at the path they expect.

### Keeping the values in a GitHub environment

To keep the values in GitHub as well (a deployment job can read them there; none does yet), copy them from your local `.env.production` (the file of the environment; `.env.development` is the one of your machine) with
[`deploy/sync-github-env.mjs`](../../deploy/sync-github-env.mjs). It needs the GitHub CLI signed in (`gh auth login`) with the rights of an
administrator of the repository:

```bash
node deploy/sync-github-env.mjs production --dry-run
node deploy/sync-github-env.mjs production --create
```

- The tokens, keys and connection strings (names ending in `TOKEN`, `KEY`, `SECRET`, `PASSWORD` or `URI`) become **secrets**; the rest become
  **variables**. Only the names of `.env.example` are copied; an empty value is skipped.
- Each value goes to the GitHub CLI on its standard input: the script prints names only, and no value reaches a command line or the shell
  history. GitHub never shows a secret again, so keep your own copy of the file.
- Copy every variable, the four `*_FILE` paths included: they are required, and the paths of `.env.example` are the right ones on the VM
  too (the owner-edited files are mounted where they point). `--exclude` is only for a name you mean to keep out of GitHub.
- `--create` creates the environment when it does not exist; `--prune` deletes what the environment holds and the file does not name
  (without it, the script lists those names); `--file` reads another file than `.env.<environment>`; `--repo owner/name` names the repository.
- Then restrict the environment to the branch `main` (*Settings* → *Environments* → `production` → *Deployment branches*), so that only a
  workflow running on `main` can read the secrets.
- Run it again after you change a value: it overwrites the values it copies.

## 6. Start

```bash
cd ~/news-bot && git checkout main      # or a tag: git checkout v0.1.0
docker compose -f deploy/compose.yaml up -d --build
docker compose -f deploy/compose.yaml logs --tail 20
```

The log shows `started` and `admin bot polling` (JSON lines). Send `/start` in the admin chat: the admin bot answers.

- **Restart policy:** `restart: unless-stopped` brings the container back after a crash and after a reboot of the VM; `docker compose -f deploy/compose.yaml stop` keeps it stopped until you start it again.
- **Log rotation:** the container keeps the last three files of 10 MB (`docker compose … logs` reads them); nothing else grows on the disk.
- **Changing an owner-edited file:** edit `/opt/news-bot/config/*.json` (or the environment file), then `docker compose -f deploy/compose.yaml restart`
  (after a change of the environment file use `up -d --force-recreate`, which reads it again). An invalid file stops the start: read the log.

## 7. Updating

```bash
~/news-bot/deploy/update.sh v0.1.0      # a version tag; with no argument, the tip of main
```

The script fetches the sources, builds the image, replaces the container and prints its state. The environment file and the owner-edited files are not touched.
To go back, run it with the previous tag. A version that needs a new variable says so in its [changelog](../../CHANGELOG.md): add it to `.env.production` and copy that to the VM first.

## 8. Check that it survives a reboot

1. `sudo reboot`, wait a minute, connect again.
2. `docker compose -f ~/news-bot/deploy/compose.yaml ps` shows the container `Up`, and its log shows a new `started`.
3. `/stats` in the admin chat answers.

## Free-tier notes

Oracle's Always Free resources stay free while the instance stays within the shapes above; an instance of an idle account may be reclaimed, so log in now and then. MongoDB Atlas M0 is
limited to 512 MB, which the retention period keeps far from (posts are kept in the store after they are deleted from Telegram, a few kilobytes each). The use of Tavily and Gemini per day is measured in task 6.4.
