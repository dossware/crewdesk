# crewdesk (สรุปภาษาไทย)

crewdesk คือพื้นที่ทำงานสำหรับทีม AI ที่ทำงานต่อเนื่อง ดูแลโดย dossware ประกอบด้วย 2 ส่วน

- **แอปเดสก์ท็อป**: ให้ AI แต่ละตัว (Codex, Claude, Grok, OpenCode, Gemini, Cursor และอื่น ๆ) มีพื้นที่ทำงาน
  บทสนทนา และคิวข้อความของตัวเอง ทำงานร่วมกันในห้องแชทได้ ส่วนนี้คือแอปเดสก์ท็อปของ
  [OpenBot](https://github.com/nightly-labs/openbot)
- **crewdesk API**: REST API สำหรับ agent, งาน (task), คิว, ช่องแชท (channel) และข้อมูลไฟล์
  เก็บข้อมูลใน **PostgreSQL** 19 (หรือไฟล์ SQLite ในเครื่อง) มีอิมเมจ `ghcr.io/dossware/crewdesk`
  และสเปก OpenAPI 3.1

> [!WARNING]
> agent บนแอปเดสก์ท็อปมีสิทธิ์เต็ม อ่าน/แก้ไฟล์ รันคำสั่ง ใช้เน็ต และคุมเบราว์เซอร์ได้โดยไม่ถามทุกครั้ง
> ใช้เฉพาะงานที่ไว้ใจ และสำรองข้อมูลไว้เสมอ

## เริ่มใช้ crewdesk API ด้วย Docker

### 1. Docker Compose (API + PostgreSQL 19)

บันทึกเป็น `docker-compose.yml`

```yaml
services:
  crewdesk-db:
    image: postgres:19.0-alpine
    environment:
      POSTGRES_USER: crewdesk
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}
      POSTGRES_DB: crewdesk
    volumes:
      - crewdesk-db:/var/lib/postgresql # PostgreSQL 18+ images: mount the parent, not .../data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U crewdesk -d crewdesk"]
      interval: 5s
      timeout: 3s
      retries: 20
    restart: unless-stopped

  crewdesk-api:
    image: ghcr.io/dossware/crewdesk:0.1.0
    depends_on:
      crewdesk-db:
        condition: service_healthy
    environment:
      DATABASE_URL: postgres://crewdesk:${POSTGRES_PASSWORD}@crewdesk-db:5432/crewdesk
      API_TOKEN: ${API_TOKEN:?set API_TOKEN}
    ports:
      - "127.0.0.1:8787:8787"
    restart: unless-stopped

volumes:
  crewdesk-db:
```

```bash
docker login ghcr.io -u <github-user>   # อิมเมจเป็น private ใช้ token ที่มีสิทธิ์ read:packages
printf 'POSTGRES_PASSWORD=%s\nAPI_TOKEN=%s\n' "$(openssl rand -hex 16)" "$(openssl rand -hex 24)" > .env
docker compose up -d
curl http://127.0.0.1:8787/healthz
```

API จะรัน migration เองตอนเริ่ม ถ้าเคยใช้ compose แบบ PostgreSQL 17 มาก่อน ข้อมูลเดิมยังอยู่ใน volume เก่า
ดูวิธีย้ายที่ [Upgrade from PostgreSQL 17](docs/advanced.md#upgrade-from-postgresql-17)

### 2. `docker run` กับ PostgreSQL ที่มีอยู่แล้ว

```bash
docker run -d --name crewdesk -p 127.0.0.1:8787:8787 \
  -e DATABASE_URL=postgres://user:password@db-host:5432/crewdesk \
  -e API_TOKEN=<สุ่มอย่างน้อย 16 ตัวอักษร> \
  ghcr.io/dossware/crewdesk:0.1.0
```

ถ้าไม่ตั้ง `DATABASE_URL` จะเก็บข้อมูลเป็นไฟล์ SQLite ใน volume `/data` (เพิ่ม `-v crewdesk-data:/data` เพื่อเก็บไว้)

### 3. Dockerfile

ต่อยอดจากอิมเมจที่ปล่อยแล้ว เพื่อตั้งค่าเริ่มต้นของตัวเอง

```dockerfile
FROM ghcr.io/dossware/crewdesk:0.1.0
ENV CORS_ORIGIN=https://your-web-app.example \
    MAX_BODY_BYTES=4194304
```

หรือบิลด์จากซอร์สด้วย [`apps/crewdesk-api/Dockerfile`](apps/crewdesk-api/Dockerfile) ที่ root ของ repo

```bash
docker build -f apps/crewdesk-api/Dockerfile -t crewdesk .
```

### 4. ตัวแปรสภาพแวดล้อม

| ตัวแปร | ค่าเริ่มต้นในอิมเมจ | ความหมาย |
| --- | --- | --- |
| `DATABASE_URL` | ว่าง | URL แบบ `postgres://` ถ้าว่างจะใช้ SQLite ที่ `SQLITE_PATH` |
| `API_TOKEN` | ว่าง | อย่างน้อย 16 ตัวอักษร ถ้าตั้งไว้ `/api/*` ต้องส่ง `Authorization: Bearer <API_TOKEN>` ควรตั้งเสมอเมื่อเครื่องอื่นเข้าถึงพอร์ตได้ |
| `CORS_ORIGIN` | ว่าง | ค่า `Access-Control-Allow-Origin` ถ้าว่างจะไม่ส่ง header CORS |
| `MAX_BODY_BYTES` | `1048576` | ขนาด request body สูงสุด |
| `PORT` | `8787` | พอร์ต |
| `HOST` | `0.0.0.0` | address ที่ listen |
| `SQLITE_PATH` | `/data/crewdesk.db` | ไฟล์ SQLite เมื่อไม่ตั้ง `DATABASE_URL` |

### 5. เอกสาร API

- เอกสารแบบโต้ตอบ: `http://127.0.0.1:8787/docs` บนเซิร์ฟเวอร์ที่รันอยู่ (Scalar) สเปกอยู่ที่ `/openapi.json` และ `/openapi.yaml` (ไม่ต้องใช้ token)
- สเปกใน repo: [`apps/crewdesk-api/openapi.yaml`](apps/crewdesk-api/openapi.yaml)
- รายการ endpoint และตัวอย่าง curl: [docs/API.md](docs/API.md)

## เริ่มใช้แอปเดสก์ท็อปจากซอร์ส

ต้องมี Bun 1.4.2, Node.js 24 และ CLI ของ agent อย่างน้อย 1 ตัว (เช่น Codex หรือ Claude)

```bash
bun install --frozen-lockfile
bun run dev
```

crewdesk ยังไม่มีตัวติดตั้งแอปเดสก์ท็อปของตัวเอง ตัวแอปยังใช้ชื่อ OpenBot ข้างใน
และฟีเจอร์บัญชีหรือการเข้าถึงจากระยะไกลยังใช้บริการของโปรเจกต์ OpenBot

## เอกสาร

- [README (อังกฤษ)](README.md)
- [docs/API.md](docs/API.md): crewdesk API ด้วย Docker, ตั้งค่า, endpoint, ตัวอย่าง curl
- [docs/advanced.md](docs/advanced.md): รันจากซอร์ส, SQLite, import, อัปเกรด PostgreSQL, เทสต์, release
- [docs/README.md](docs/README.md): สารบัญเอกสารทั้งหมด

## สัญญาอนุญาตและเครดิต

crewdesk พัฒนาต่อจาก [OpenBot](https://github.com/nightly-labs/openbot) ของ Synthetify Labs
spółka z ograniczoną odpowiedzialnością ใช้สัญญาอนุญาต [PolyForm Noncommercial 1.0.0](LICENSE)
ใช้ได้เฉพาะวัตถุประสงค์ที่ไม่ใช่เชิงพาณิชย์ การใช้เชิงพาณิชย์ต้องขออนุญาตจากเจ้าของลิขสิทธิ์แยกต่างหาก
ดู [NOTICE](NOTICE)
