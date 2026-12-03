# Deploying Brainrot on a Google Cloud VM

You'll end up with Brainrot running on its own always-on server, reachable from any browser, with free HTTPS.

**How it fits together:** one Compute Engine VM runs two Docker containers.
`web` (Caddy) serves the React app, handles HTTPS and forwards `/api/...` to `backend`
(gunicorn + Flask + your embedding model). Your database and vector store live on the VM's disk
in a Docker volume, so they survive restarts and updates.

**Time:** about 45 minutes the first time, most of it waiting for the first build.
**Cost:** free while your Google Cloud trial credit lasts, then roughly the price of the VM
(an `e2-medium` is about US$25 a month, so check Google's pricing calculator). See "When the trial ends" at the bottom.

You need: a Google account, a payment method for Google's identity check, your Groq API key, and
(optional, for HTTPS) a domain or a free DuckDNS name.

---

## 1. Create the Google Cloud project and set a budget alert

1. Go to <https://console.cloud.google.com> and accept the **free trial** offer when prompted.
   (It only works if you have never used Google Cloud's free trial before.)
2. Create a project called `brainrot` (top bar, project picker, **New project**).
3. Open **Billing, Budgets & alerts, Create budget**. Set a small amount (for example $20) with alerts at 50%, 90% and 100%.
   Alerts only email you; they don't stop anything. A trial account is not charged unless you manually upgrade.

## 2. Create the VM

1. Open **Compute Engine, VM instances** and click **Create instance** (enable the API if asked, it takes a minute).
2. Fill in:
   - **Name:** `brainrot`
   - **Region:** anywhere near you (for example `asia-south1`, Mumbai)
   - **Machine type:** `e2-medium` (2 vCPU, 4 GB RAM). Don't pick a smaller one; PyTorch needs the memory.
   - **Boot disk:** click *Change*, choose **Ubuntu 24.04 LTS**, **Balanced persistent disk**, **30 GB**.
   - **Firewall:** tick **Allow HTTP traffic** and **Allow HTTPS traffic**.
3. Click **Create**. When it's running, note the **External IP**.

## 3. Reserve a fixed IP

Without this, the IP can change when the VM restarts and your domain would break.

Open **VPC network, IP addresses**, find the VM's external address, and choose **Reserve** (name it `brainrot-ip`).
Remember to delete the reserved IP when you delete the VM, since an unattached reserved IP is billed.

## 4. Connect and install Docker

In **VM instances**, click **SSH** next to your VM (it opens a terminal in your browser). Then:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
```

Close the SSH window and open it again (so the new group applies), then check:

```bash
docker compose version
```

Add 2 GB of swap as a safety net while PyTorch loads:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 5. Put the project on the VM

**Option A: from GitHub** (recommended; makes updates easy). Push the updated project to your repo first.
Make sure `.env` files are NOT committed (the included `.gitignore` files cover this).

```bash
git clone https://github.com/YOUR_USERNAME/brainrot.git ~/brainrot
```

**Option B: upload the zip.** In the SSH window click the gear icon, **Upload file**, pick `brainrot-updated.zip`, then:

```bash
sudo apt-get update && sudo apt-get install -y unzip
unzip brainrot-updated.zip && mv brainrot-main brainrot
```

## 6. Configure it

```bash
cd ~/brainrot
cp .env.example .env
openssl rand -hex 32        # copy the long random line it prints
nano .env
```

Fill in `GROQ_API_KEY`, paste the random line as `JWT_SECRET_KEY`, and set `SITE_URL=http://YOUR_EXTERNAL_IP`.
No quotes and no spaces around `=`. Save with `Ctrl+O`, `Enter`, then `Ctrl+X`.

The app refuses to start with a missing or weak `JWT_SECRET_KEY`, on purpose.

## 7. Start it

```bash
docker compose up -d --build
```

The first build takes roughly 10 to 20 minutes (it downloads CPU PyTorch and the embedding model). Watch progress with:

```bash
docker compose logs -f backend      # Ctrl+C to stop watching
docker compose ps                   # both services should show "running" and backend "healthy"
```

Now open `http://YOUR_EXTERNAL_IP` in your browser and sign up. You're live.

## 8. Turn on HTTPS (recommended)

Over plain HTTP, passwords and login tokens travel unencrypted, so do this before sharing the link.

1. Get a name that points at your reserved IP:
   - **Your own domain:** add an **A record** for the name (for example `brainrot.yourdomain.com`) pointing to the IP.
   - **Free option:** sign in at <https://www.duckdns.org>, create a subdomain (for example `brainrot-dny.duckdns.org`)
     and set its IP to your reserved IP.
2. Wait a few minutes, then check that it resolves: `nslookup your-name` should show your IP.
3. Edit `.env`:

   ```
   SITE_ADDRESS=brainrot-dny.duckdns.org
   SITE_URL=https://brainrot-dny.duckdns.org
   ```
4. Apply it: `docker compose up -d`

Caddy requests and renews a free certificate automatically. If it doesn't work, run
`docker compose logs web`. The usual causes are DNS not pointing at the IP yet, or the HTTP/HTTPS firewall boxes not ticked.

## 9. Everyday commands

| What | Command (run in `~/brainrot`) |
| --- | --- |
| See what's running | `docker compose ps` |
| Backend logs | `docker compose logs -f backend` |
| Restart | `docker compose restart` |
| Update after pushing new code | `git pull && docker compose up -d --build` |
| Stop everything | `docker compose down` (your data volume is kept) |
| Free disk space from old images | `docker image prune -f` |

## 10. Backups

```bash
bash deploy/backup.sh
```

This writes `backups/brainrot-DATE.tar.gz` (database plus vector store). **Download it off the VM**:
in the browser SSH window click the gear icon, **Download file**, and enter `~/brainrot/backups/brainrot-DATE.tar.gz`.

Optional weekly automatic backup (Sundays at 03:00): run `crontab -e` and add

```
0 3 * * 0 cd $HOME/brainrot && bash deploy/backup.sh >> backups/backup.log 2>&1
```

(Still download the files now and then. A backup on the same VM doesn't help if the VM is deleted.)

**Restore** a backup (this replaces current data):

```bash
cd ~/brainrot
docker compose stop backend
docker compose run --rm --no-deps -T backend sh -c \
  "cd /data && rm -rf vector_store && tar xzf - && mv -f brainrot.backup.db brainrot.db" \
  < backups/brainrot-DATE.tar.gz
docker compose up -d
```

**Bringing over your existing laptop data (optional).** Your database and vector store belong together, so move both.

1. On your PC, find `brainrot.db` (usually `backend\instance\brainrot.db`) and the `vector_store` folder (in `backend`).
   Copy both into one new folder and run this inside it (Windows 10/11 include `tar`):

   ```
   tar -czf mydata.tar.gz brainrot.db vector_store
   ```
2. Upload `mydata.tar.gz` to the VM (SSH window, gear icon, **Upload file**).
3. On the VM:

   ```bash
   cd ~/brainrot
   docker compose stop backend
   docker compose run --rm --no-deps -T backend sh -c \
     "cd /data && rm -rf vector_store && tar xzf -" < ~/mydata.tar.gz
   docker compose up -d
   ```

The app upgrades an older database automatically when it starts.

## 11. Troubleshooting

| Problem | Likely cause and fix |
| --- | --- |
| Page doesn't load at all | HTTP/HTTPS firewall boxes weren't ticked (VM, Edit, Networking), or `docker compose ps` shows a service down. |
| "502 Bad Gateway" right after starting | The backend is still loading PyTorch (up to 2 to 3 minutes). Wait, then check `docker compose logs backend`. |
| Backend exits with "JWT_SECRET_KEY must be set" | Fill in `JWT_SECRET_KEY` in `.env` (see step 6), then `docker compose up -d`. |
| Build fails or gets "Killed" | Out of memory: confirm the VM is `e2-medium` and the swap from step 4 is on (`free -h`). Then rerun `docker compose up -d --build`. |
| HTTPS certificate not issued | The name doesn't point at the IP yet, or ports 80/443 are blocked. See `docker compose logs web`. |
| Chat or quiz says the AI service had a problem | Check `GROQ_API_KEY` and `GROQ_MODEL` in `.env`, and `docker compose logs backend`. Groq retires models from time to time. |
| YouTube links fail | YouTube often blocks transcript requests from cloud servers. This can work on your laptop and fail here. |
| Everyone got logged out after an update | You changed `JWT_SECRET_KEY`. Log in again. |
| Disk full | `docker image prune -f`, and delete old files in `backups/`. |

## Security notes

- Keep `.env` private and never commit it. If a key leaks, revoke it and create a new one.
- Run `sudo apt-get update && sudo apt-get upgrade -y` once a month.
- The login endpoint has no rate limiting yet, so someone could try many passwords. For a public launch, add Flask-Limiter.
- Anyone can sign up. If you only want friends to use it, you'd need to add an invite code or disable signup.

## When the trial ends

Your Billing page shows the credit left and the trial end date (about 90 days from signup). Before that date, pick one:

1. **Keep it:** upgrade to a paid account (Billing, Upgrade). Expect about the cost of the VM, and set a budget alert.
2. **Stop it:** download a backup, then delete the VM and the reserved IP (**VPC network, IP addresses, Release**).
3. **Move it:** the same Docker setup runs on any VM, for example another cloud provider. Restore your backup there.

If you do nothing, Google stops your resources after a short grace period and later deletes them, so decide before the date.
