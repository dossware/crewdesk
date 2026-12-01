import { defineMessages } from "../../message";

export const messages = defineMessages("notification", {
  "notification.needsInput": "ต้องการข้อมูลจากคุณ",
  "notification.needsApproval": "ต้องการการอนุมัติจากคุณ",
  "notification.needsBrowserStep": "ต้องให้คุณทำขั้นตอนในเบราว์เซอร์ให้เสร็จ",
  "notification.waitsForSignIn": "รอการเข้าสู่ระบบ {provider}",
  "notification.needsApprovalFor": "ต้องการการอนุมัติจากคุณ: {action}",
  "notification.finished": "ทำงานเสร็จแล้ว",
  "notification.workflowApproval": "มีขั้นตอนที่รอการอนุมัติจากคุณ",
  "notification.workflowOutput": "เวิร์กโฟลว์มีผลลัพธ์ใหม่",
  "notification.failed": "หยุดเพราะเกิดข้อผิดพลาด",
  "notification.subagentFailed": "ซับเอเจนต์หยุดเพราะเกิดข้อผิดพลาด",
  "notification.subagentFailedFor": "ซับเอเจนต์หยุดเพราะเกิดข้อผิดพลาด: {task}",
  "notification.channelTitle": "{agent} ใน {channel}",
  "notification.channelMessage": "ส่งข้อความแล้ว",
  "notification.usageLimit.title": "บัญชี {provider} ถึงขีดจำกัดแล้ว",
  "notification.usageLimit.body": {
    one: "มีเอเจนต์ {count} ตัวกำลังรอ Agents จะลองใหม่ภายหลัง",
    other: "มีเอเจนต์ {count} ตัวกำลังรอ Agents จะลองใหม่ภายหลัง",
  },
  "notification.usageLimit.bodyResets": {
    one: "มีเอเจนต์ {count} ตัวกำลังรอ รีเซ็ต {reset}",
    other: "มีเอเจนต์ {count} ตัวกำลังรอ รีเซ็ต {reset}",
  },
  "notification.machineAlert.disk": "{server}: ดิสก์เต็ม {percent}",
  "notification.machineAlert.memory": "{server}: ใช้หน่วยความจำ {percent}",
  "notification.machineAlert.cpu": "{server}: CPU ไม่ว่าง {percent}",
  "notification.machineAlert.body": "เกินระดับแจ้งเตือน {level} ดูที่การตั้งค่าเซิร์ฟเวอร์ > พื้นที่จัดเก็บ",
  "notification.test": "การแจ้งเตือนทำงานแล้ว",
  "notification.welcome": "Agents จะแจ้งที่นี่เมื่อเอเจนต์ต้องการคุณ",
  "notification.toast.region": "การแจ้งเตือน",
  "notification.toast.close": "ปิดการแจ้งเตือน",
});
