# Single EC2 deployment

This setup runs the web client, API, WebSockets, Redis, simulator and background workers in one Docker container. MongoDB remains in Atlas. It is intended for a small evaluation deployment and has one server as a single point of failure.

## 1. Prepare EC2

Choose a region near your users and Atlas cluster. Start with Ubuntu 24.04 and a `t3.small` (2 GiB RAM). Check the price and credit eligibility in your AWS console before launching. Use a small gp3 disk, such as 20 GiB. Use a public subnet with internet access.

Allow inbound TCP 80 and 443 in the security group. Allow SSH 22 only from your IP. Keep 5000, 6379 and MongoDB ports closed to the internet. A stable public IP and DNS A record are needed for the HTTPS hostname. Public IPv4, disk and data transfer can incur charges. Set an AWS budget alert.

## 2. Connect and install Docker

Connect using the EC2 console's SSH instructions. Install Docker Engine and the Compose plugin using the [Docker Ubuntu instructions](https://docs.docker.com/engine/install/ubuntu/). Verify with

```bash
sudo docker version
sudo docker compose version
```

Copy your project onto EC2 or clone your repository. Make sure the Dockerfile and `deploy` directory are included in the version you copy.

## 3. Configure the application

From the project directory, run

```bash
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
nano deploy/.env
```

Set `SITE_ADDRESS` to your DNS name and `CORS_ORIGINS` to its full HTTPS origin. Point its DNS A record to the EC2 public IP. Set `MONGODB_URI` to the Atlas connection string. Add the EC2 public IP to the Atlas network access allowlist as a `/32` entry. Use an Atlas user with access only to the intended database.

Generate `JWT_SECRET` with `openssl rand -hex 32`. Set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` that meets the signup rules. Add your OpenAI and Gemini keys for their respective AI features. Set all three VAPID values for wicket push notifications. Keep the file private and out of Git. Existing admin passwords are not reset by changing the environment.

## 4. Start and check

```bash
sudo docker compose -f deploy/compose.yml up -d --build
sudo docker compose -f deploy/compose.yml ps
sudo docker compose -f deploy/compose.yml logs --tail 80
curl https://YOUR_DOMAIN/api/health
```

Caddy obtains a certificate once DNS and ports 80/443 work. Open `https://YOUR_DOMAIN` and test login, Demo live updates, chat, predictions, leaderboard, Ask Match, summaries, push and voice. Push requires browser permission and valid VAPID keys. Voice requires microphone permission. AI provider usage and quotas are separate from AWS credits.

## 5. Updates and data

After updating the project files, run the same `up -d --build` command. The named volumes retain uploads, Redis data and certificates across container replacements. Back up Atlas and the volumes before major updates. Avoid `docker compose down -v`, which deletes the named volumes. A single EC2 instance cannot provide failover.

To stop the container, use `sudo docker compose -f deploy/compose.yml down`. EC2, disk and public IP charges may continue until the corresponding AWS resources are stopped or released. Check billing after cleanup.
