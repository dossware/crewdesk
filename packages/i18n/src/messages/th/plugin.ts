import { defineMessages } from "../../message";

export const messages = defineMessages("plugin", {
  "plugin.link.website": "เว็บไซต์",
  "plugin.link.privacyPolicy": "นโยบายความเป็นส่วนตัว",
  "plugin.link.terms": "ข้อกำหนดการให้บริการ",
  "plugin.copyLink": "คัดลอกลิงก์",
  "plugin.askPrompt": "ถาม {name}: {prompt}",
  "plugin.section.skills": "สกิล",
  "plugin.section.information": "ข้อมูล",
  "plugin.info.developer": "ผู้พัฒนา",
  "plugin.info.category": "หมวดหมู่",
  "plugin.info.version": "เวอร์ชัน",
  "plugin.uninstallDialog.title": "ยกเลิกการเชื่อมต่อ {name} ไหม",
  "plugin.uninstallDialog.description": "การกระทำนี้จะลบสิ่งที่ {name} ติดตั้งบนคอมพิวเตอร์นี้ ส่วนอื่นบนโฮสต์หรือเอเจนต์นี้จะไม่เปลี่ยน",
  "plugin.uninstallDialog.confirm": "ยกเลิกการเชื่อมต่อ",
  "plugin.uninstallDialog.appsLabel": "แอปที่จะลบ {number}",
  "plugin.uninstallDialog.appsTitle": "แอปที่ถูกลบจากโฮสต์นี้",
  "plugin.uninstallDialog.appsNote": "เครื่องมือของแอปจะใช้ไม่ได้อีก และการเข้าสู่ระบบที่ Agents เก็บไว้ให้แอปเหล่านั้นจะถูกลืม",
  "plugin.uninstallDialog.skillsLabel": "สกิลที่จะลบ {number}",
  "plugin.uninstallDialog.skillsTitle": "สกิลที่ถูกลบจาก {agentName}",
});
