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

## เริ่มใช้ crewdesk API

```bash
git clone https://github.com/dossware/crewdesk.git
cd crewdesk
export API_TOKEN=$(openssl rand -hex 24)
docker compose -f apps/crewdesk-api/docker-compose.yml up -d
curl http://127.0.0.1:8787/healthz
```

ฐานข้อมูลใน compose คือ PostgreSQL 19 (`postgres:19.0-alpine`) ถ้าเคยใช้ compose แบบ PostgreSQL 17
มาก่อน ข้อมูลเดิมยังอยู่ใน volume เก่า ดูวิธีย้ายข้อมูลที่
[Upgrade from PostgreSQL 17](docs/API.md#upgrade-from-postgresql-17)

เปิด `http://127.0.0.1:8787/docs` เพื่อดูเอกสาร API แบบโต้ตอบได้ อิมเมจเป็นแบบ private
ต้อง `docker login ghcr.io` ด้วย token ที่มีสิทธิ์ `read:packages` ก่อน pull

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
- [docs/API.md](docs/API.md): เอกสาร crewdesk API ฉบับเต็ม
- [docs/README.md](docs/README.md): สารบัญเอกสารทั้งหมด

## สัญญาอนุญาตและเครดิต

crewdesk พัฒนาต่อจาก [OpenBot](https://github.com/nightly-labs/openbot) ของ Synthetify Labs
spółka z ograniczoną odpowiedzialnością ใช้สัญญาอนุญาต [PolyForm Noncommercial 1.0.0](LICENSE)
ใช้ได้เฉพาะวัตถุประสงค์ที่ไม่ใช่เชิงพาณิชย์ การใช้เชิงพาณิชย์ต้องขออนุญาตจากเจ้าของลิขสิทธิ์แยกต่างหาก
ดู [NOTICE](NOTICE)
