import { defineMessages } from "../../message";

export const messages = defineMessages("startup", {
  "startup.failedTitle": "crewdesk เริ่มต้นไม่สำเร็จ",
  "startup.failedBody": "{message}\n\nข้อมูลในเครื่องไม่ได้ถูกรีเซ็ตหรือเขียนทับ ดูคู่มือแก้ปัญหาสำหรับขั้นตอนการกู้คืน",
  "startup.archiveChangedTitle": "ไฟล์ของ crewdesk ถูกเปลี่ยนแปลง",
  "startup.archiveChangedBody":
    "โปรแกรมอื่นได้เปลี่ยนไฟล์ app.asar ของ crewdesk ตอนนี้ยังรันได้ แต่จะเปิดไม่ได้อีกหลังจากออกจากแอป\n\nหากต้องการซ่อม crewdesk ให้ติดตั้งใหม่ ข้อมูลในเครื่องยังอยู่",
  "startup.archiveChangedDownload": "ดาวน์โหลด crewdesk",
  "startup.filesDamagedBody": "ไฟล์บางส่วนของ crewdesk เสียหายหรือหายไป\n\nหากต้องการซ่อม crewdesk ให้ติดตั้งใหม่ ข้อมูลในเครื่องยังอยู่",
  "startup.newerDataUpdatingTitle": "กำลังอัปเดต crewdesk",
  "startup.newerDataUpdatingBody":
    "crewdesk รุ่นใหม่กว่าได้บันทึกข้อมูลของคุณไว้ crewdesk จะติดตั้งรุ่นล่าสุดแล้วเปิดอีกครั้ง\n\nข้อมูลในเครื่องไม่ได้ถูกรีเซ็ตหรือเขียนทับ",
  "startup.newerDataTitle": "ติดตั้ง crewdesk รุ่นล่าสุด",
  "startup.newerDataBody":
    "crewdesk รุ่นใหม่กว่าได้บันทึกข้อมูลของคุณไว้ และรุ่นนี้ ({version}) เปิดข้อมูลนั้นไม่ได้ ติดตั้งรุ่นล่าสุดเพื่อเปิดข้อมูลของคุณ\n\nข้อมูลในเครื่องไม่ได้ถูกรีเซ็ตหรือเขียนทับ",
  "startup.newerDataDownload": "ดาวน์โหลด crewdesk",
  "startup.newerDataGuide": "เปิดคู่มือ",
  "startup.newerDataQuit": "ออก",
  "startup.newerDataLoopTitle": "crewdesk รุ่นล่าสุดเปิดไม่สำเร็จ",
  "startup.newerDataLoopBody":
    "crewdesk รุ่นใหม่กว่าได้บันทึกข้อมูลของคุณไว้ และรุ่นนี้ ({version}) เปิดข้อมูลนั้นไม่ได้ crewdesk {loopVersion} หยุดก่อนเปิดหลายครั้งติดกัน จึงไม่ติดตั้งซ้ำ\n\nติดตั้งรุ่นที่ใหม่กว่า {loopVersion} เมื่อมีให้ใช้ หากต้องการความช่วยเหลือ ให้เปิดคู่มือ\n\nข้อมูลในเครื่องไม่ได้ถูกรีเซ็ตหรือเขียนทับ",
  "startup.newerDataReleases": "แสดงรุ่นที่เผยแพร่",
  "startup.recoveryWindowTitle": "การกู้คืน crewdesk",
  "startup.recoveryTitle": "crewdesk เปิดไม่สำเร็จ",
  "startup.recoveryBody": {
    one: "crewdesk {version} หยุดก่อนเปิด {count} ครั้งติดกัน ข้อมูลในเครื่องไม่ได้ถูกรีเซ็ตหรือเขียนทับ",
    other: "crewdesk {version} หยุดก่อนเปิด {count} ครั้งติดกัน ข้อมูลในเครื่องไม่ได้ถูกรีเซ็ตหรือเขียนทับ",
  },
  "startup.recoveryHint": "ลองอีกครั้ง หรือติดตั้งรุ่นล่าสุดที่เคยเปิดได้ หากต้องการความช่วยเหลือ ให้ส่งออกข้อมูลวินิจฉัยแล้วส่งไฟล์ไปพร้อมรายงาน",
  "startup.recoveryHintLatest":
    "crewdesk ไม่พบรุ่นก่อนหน้าที่เปิดข้อมูลของคุณได้ ลองอีกครั้ง หรือติดตั้งรุ่นล่าสุด หากต้องการความช่วยเหลือ ให้ส่งออกข้อมูลวินิจฉัยแล้วส่งไฟล์ไปพร้อมรายงาน",
  "startup.recoveryRetry": "ลองอีกครั้ง",
  "startup.recoveryPreviousVersion": "ดาวน์โหลดรุ่นก่อนหน้า",
  "startup.recoveryLatestVersion": "ดาวน์โหลดรุ่นล่าสุด",
  "startup.recoveryExportDiagnostics": "ส่งออกข้อมูลวินิจฉัย",
  "startup.recoveryOpenDataFolder": "เปิดโฟลเดอร์ข้อมูล",
  "startup.recoveryQuit": "ออก",
  "startup.recoveryDiagnosticsSaved": "บันทึกไฟล์ข้อมูลวินิจฉัยแล้ว",
  "startup.recoveryActionFailed": "crewdesk ดำเนินการนี้ไม่สำเร็จ",
});
