import { defineMessages } from "../../message";

export const messages = defineMessages("attachment", {
  "attachment.openFile": "เปิดไฟล์",
  "attachment.preview": "ดูตัวอย่าง {name}",
  "attachment.notFound": "ไม่พบไฟล์",
  "attachment.download": "ดาวน์โหลด {name}",
  "attachment.downloadProgress": "{received} จาก {total}",
  "attachment.stopDownload": "หยุดดาวน์โหลด {name} {percent}%",
  "attachment.downloadFailed": "ดาวน์โหลดไม่สำเร็จ",
  "attachment.retryDownload": "ลองดาวน์โหลด {name} อีกครั้ง",
  "attachment.open": "เปิด {name}",
  "attachment.loadMedia": "เล่น {name}",
  "attachment.previewUnavailable": "ดูตัวอย่างไม่ได้",
  "attachment.error.preview": "ดูตัวอย่าง {name} ไม่ได้ ลองอีกครั้ง",
  "attachment.error.download": "ดาวน์โหลดไฟล์แนบไม่ได้ ลองอีกครั้ง",
  "attachment.error.open": "เปิดหรือบันทึกไฟล์แนบนี้ไม่ได้ ลองอีกครั้ง",
  "attachment.error.openFile": "เปิดไฟล์นี้ไม่ได้ ลองอีกครั้ง",
  "attachment.error.fileFallback": "ไฟล์",
  "attachment.error.fileNotFound": "ไม่พบ “{name}” ที่เส้นทางนี้ อาจถูกย้ายหรือลบไปแล้ว",
  "attachment.error.previewFile": "ดูตัวอย่าง “{name}” ไม่ได้ ลองอีกครั้ง",
});
