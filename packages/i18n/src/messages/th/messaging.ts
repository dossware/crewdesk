import { defineMessages } from "../../message";

export const messages = defineMessages("messaging", {
  "messaging.help.invalid_token": "Slack ไม่ยอมรับ Agents ในพื้นที่ทำงานนี้อีกแล้ว อาจถูกถอนการติดตั้งแล้ว เชื่อมต่อพื้นที่ทำงานอีกครั้ง",
  "messaging.help.secret_storage_unavailable":
    "Agents อ่านโทเค็นที่บันทึกไว้ในคอมพิวเตอร์นี้ไม่ได้ ยกเลิกการเชื่อมต่อพื้นที่ทำงาน แล้วเชื่อมต่อใหม่",
  "messaging.help.relay_unavailable":
    "Agents รับเหตุการณ์จาก Slack บนคอมพิวเตอร์นี้ไม่ได้ ให้เข้าสู่ระบบ ตั้งชื่อคอมพิวเตอร์นี้ในการตั้งค่าเซิร์ฟเวอร์ และเปิด Agents ค้างไว้",
  "messaging.help.not_linked": "พื้นที่ทำงานนี้ยังไม่ได้เชื่อมกับเซิร์ฟเวอร์นี้ เลือกเชื่อมต่ออีกครั้งเพื่อเชื่อมโยง",
  "messaging.discordHelp.invalid_token":
    "Discord ไม่ยอมรับ Agents ในเซิร์ฟเวอร์ Discord นี้อีกแล้ว อาจถูกลบออกแล้ว เชื่อมต่อเซิร์ฟเวอร์ Discord อีกครั้ง",
  "messaging.discordHelp.secret_storage_unavailable":
    "Agents อ่านโทเค็นที่บันทึกไว้ในคอมพิวเตอร์นี้ไม่ได้ ยกเลิกการเชื่อมต่อเซิร์ฟเวอร์ Discord แล้วเชื่อมต่อใหม่",
  "messaging.discordHelp.relay_unavailable":
    "Agents รับเหตุการณ์จาก Discord บนคอมพิวเตอร์นี้ไม่ได้ ให้เข้าสู่ระบบ ตั้งชื่อคอมพิวเตอร์นี้ในการตั้งค่าเซิร์ฟเวอร์ และเปิด Agents ค้างไว้",
  "messaging.discordHelp.not_linked": "เซิร์ฟเวอร์ Discord นี้ยังไม่ได้เชื่อมกับเซิร์ฟเวอร์ Agents นี้ เลือกเชื่อมต่ออีกครั้งเพื่อเชื่อมโยง",
});
