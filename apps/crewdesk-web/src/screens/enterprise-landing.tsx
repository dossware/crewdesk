import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
  Webhook,
} from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { checkConnection, saveConnection } from "@/lib/api";
import { t } from "@/lib/text";

type Lang = "th" | "en";

const COPY = {
  th: {
    eyebrow: "SOVEREIGN MULTI-AGENT ENTERPRISE DESK",
    h1: "ศูนย์บัญชาการ AI Agents ระดับองค์กร ที่รันบน Sovereign Cloud ของคุณเอง",
    sub: "มอบหมายงานให้ AI Agents ทำงานร่วมกับทีมผ่านแชทและช่องทางองค์กร พร้อมคุมสิทธิ์ RBAC, Human-in-the-loop Approval และ Audit Trail ครบทุกคำสั่ง — รันบน INET Cloud หรือ On-Prem ไม่ส่งข้อมูลลับออกนอกองค์กร",
    ctaConnect: "เชื่อมต่อ Workspace",
    ctaDemo: "นัดปรึกษาติดตั้งองค์กร",
    badges: [
      "รันบน INET Cloud / On-Prem 100%",
      "ออกแบบรองรับ ISO/IEC 29110 · 27001 · PDPA",
      "Web + Native Mobile + Desktop",
    ],
    nav: {
      flow: "การทำงาน",
      pillars: "มาตรฐานองค์กร",
      calc: "ประเมินความคุ้มค่า",
      integrations: "API & MCP",
      connect: "เชื่อมต่อเซิร์ฟเวอร์",
    },
    steps: [
      {
        num: "01",
        label: "เชื่อมต่อทีม & ข้อมูล",
        title: "เชื่อมช่องทางสื่อสาร เอกสาร และเครื่องมือภายในองค์กร",
        desc: "เชื่อมต่อห้องแชททีม ฐานความรู้ และเครื่องมือผ่าน MCP / API ภายใต้โครงสร้างเซิร์ฟเวอร์ของคุณเอง โดยไม่เปิดเผยข้อมูลลับออกสู่ภายนอก",
        metric: "Self-Hosted · แยกข้อมูลเฉพาะองค์กร",
      },
      {
        num: "02",
        label: "มอบหมาย AI Agents",
        title: "แบ่งบทบาทผู้ช่วย AI ประจำฝ่าย ทำงานคู่กับคนในห้องเดียว",
        desc: "ตั้งทีม AI Agents แยกตามหน้าที่ (สรุปงาน, ตรวจเอกสาร, ติดตามงาน, ซัพพอร์ต) เรียกใช้ได้ทันทีทั้งบน Web, Native Mobile และ Desktop",
        metric: "Multi-Agent · ทำงานร่วมกับทีมจริง",
      },
      {
        num: "03",
        label: "RBAC & Audit Log",
        title: "คุมสิทธิ์เข้าถึงระดับบทบาท พร้อมอนุมัติก่อนทำรายการสำคัญ",
        desc: "กำหนด Human-in-the-loop Approval ก่อนส่งข้อความหรือแก้ไขระบบภายนอก พร้อมบันทึก Audit Trail ทุกคำสั่งและผลลัพธ์แบบตรวจสอบย้อนหลังได้",
        metric: "Human-in-the-loop · Immutable Audit Trail",
      },
      {
        num: "04",
        label: "ส่งมอบพร้อมหลักฐาน",
        title: "ปิดงานไวพร้อมสรุปผล ไฟล์แนบ และตัวชี้วัด SLA ชัดเจน",
        desc: "ทุกงานที่ AI Agents ช่วยทำมีบันทึกแหล่งที่มา ไฟล์ผลลัพธ์ และระยะเวลาปิดงาน เพื่อใช้วัดประสิทธิภาพและลดงานซ้ำซ้อนขององค์กร",
        metric: "หลักฐานครบทุกงาน · วัดผล SLA ได้จริง",
      },
    ],
    pillarsEyebrow: "INET-ALIGNED ENTERPRISE GOVERNANCE",
    pillarsTitle: "4 เสาหลักที่ทำให้องค์กรกล้าใช้ AI Agents กับงานจริง",
    pillarsSub: "ออกแบบให้ผ่านเกณฑ์ความปลอดภัยและการกำกับดูแลขององค์กรไทยตั้งแต่โครงสร้างพื้นฐานจนถึงหน้าจอผู้ใช้",
    pillars: [
      {
        num: "01",
        title: "Sovereign AI & Data Residency",
        desc: "ติดตั้ง Self-Host บน Cloud ในประเทศ (เช่น INET Cloud) หรือ On-Premise ควบคุมฐานข้อมูลและคีย์เชื่อมต่อทั้งหมดเอง ออกแบบรองรับแนวทาง ISO/IEC 29110, ISO/IEC 27001 และ PDPA",
        tags: ["INET Cloud / On-Prem", "Zero Data Leakage", "ISO 29110 / 27001 Aligned"],
      },
      {
        num: "02",
        title: "Web + Native Mobile + Desktop",
        desc: "ผู้บริหารและทีมงานเข้าถึง Crewdesk ได้ครบทุกอุปกรณ์ ทั้ง Web Workspace, Native Mobile (iOS/Android) และ Desktop App ในดีไซน์ Monochrome ที่ไม่ต้องอบรมซับซ้อน",
        tags: ["Web Workspace", "iOS & Android Native", "Desktop App"],
      },
      {
        num: "03",
        title: "Quality, Governance & Audit Trail",
        desc: "บันทึก Audit Trail ทุกคำสั่งของ Agent, ระบบขออนุมัติจากคนก่อนดำเนินการที่มีผลกระทบภายนอก (Human-in-the-loop) และการติดตาม SLA การปิดงาน",
        tags: ["Audit Trail ทุกคำสั่ง", "Human-in-the-loop", "Role-Based Access"],
      },
      {
        num: "04",
        title: "Efficiency & CapEX vs OpEX Model",
        desc: "ลดชั่วโมงงานเอกสาร สรุปประชุม และงานซ้ำซ้อนของทุกแผนก พร้อมเลือกลงทุนแบบเช่าใช้ Sovereign Cloud (OpEX) หรือติดตั้งเซิร์ฟเวอร์เฉพาะองค์กร (CapEX)",
        tags: ["ลดงานซ้ำซ้อน", "CapEX / OpEX Ready", "Multi-Department"],
      },
    ],
    calcEyebrow: "TEAM EFFICIENCY & CAPEX / OPEX ESTIMATOR",
    calcTitle: "ประเมินชั่วโมงทำงานที่ AI Agents ช่วยคืนให้ทีมของคุณ",
    calcSub: "ปรับขนาดทีมและชั่วโมงงานซ้ำซ้อนต่อสัปดาห์เพื่อดูภาพรวมความคุ้มค่า (ตัวเลขเพื่อการประมาณการเบื้องต้น)",
    teamLabel: "จำนวนพนักงานที่ใช้งาน",
    teamUnit: "คน",
    hrsLabel: "ชั่วโมงงานซ้ำซ้อนที่ลดได้ / คน / สัปดาห์",
    hrsUnit: "ชม.",
    rateLabel: "ต้นทุนเวลาเฉลี่ยต่อชั่วโมง",
    rateUnit: "฿/ชม.",
    monthlyHrs: "ชั่วโมงที่คืนให้ทีมโดยประมาณ / เดือน",
    monthlyValue: "มูลค่าเวลาที่ประหยัดได้โดยประมาณ / เดือน",
    annualValue: "มูลค่าเวลาที่ประหยัดได้โดยประมาณ / ปี",
    opexBtn: "OpEX (Sovereign Cloud รายเดือน)",
    capexBtn: "CapEX (Self-Host / On-Prem)",
    opexDesc: "เริ่มใช้งานไวบน Sovereign Cloud ในไทย ขยายจำนวน Agent และทีมงานตามการใช้งานจริง",
    capexDesc: "ติดตั้งบน INET Cloud หรือเซิร์ฟเวอร์ On-Prem ขององค์กร คุมโมเดลและข้อมูลภายใน 100%",
    intEyebrow: "OPEN API, MCP & WEBHOOKS",
    intTitle: "เชื่อมเครื่องมือองค์กรผ่านมาตรฐาน MCP และ Open API",
    intSub: "ต่อยอดเข้ากับ ERP, CRM, Git, ระบบ Ticket และฐานข้อมูลภายในได้อย่างปลอดภัย",
    integrations: [
      {
        title: "MCP (Model Context Protocol)",
        desc: "เชื่อมต่อเครื่องมือและแหล่งข้อมูลภายในองค์กรผ่านมาตรฐานเปิดพร้อมแยกสิทธิ์ราย Agent",
      },
      {
        title: "REST API & Scoped Tokens",
        desc: "สั่งงาน สร้างห้อง หรือดึงบันทึก Audit Log เข้าสู่ระบบกลางขององค์กรผ่าน API Token",
      },
      { title: "Event Webhooks", desc: "แจ้งเตือนเมื่อมีคำขออนุมัติ งานเสร็จสมบูรณ์ หรือเหตุผิดปกติไปยังระบบ Monitoring ภายใน" },
    ],
    connectEyebrow: "CONNECT TO YOUR CREWDESK SERVER",
    connectTitle: "เชื่อมต่อเซิร์ฟเวอร์ Crewdesk ขององค์กร",
    connectSub: "กรอกที่อยู่เซิร์ฟเวอร์และ Token เพื่อเข้าสู่ Workspace ทันที หรือติดต่อทีม Dossware เพื่อติดตั้งระบบนำร่อง",
    footerCopy: "Crewdesk โดย Dossware — Sovereign Multi-Agent Enterprise Desk",
    footerNote: "ออกแบบรองรับแนวทาง ISO/IEC 29110, ISO/IEC 27001 และ PDPA",
  },
  en: {
    eyebrow: "SOVEREIGN MULTI-AGENT ENTERPRISE DESK",
    h1: "Self-hosted multi-agent enterprise desk on your own sovereign cloud",
    sub: "Assign specialized AI agents to collaborate with your teams with strict RBAC, human-in-the-loop approvals, and complete audit trails — deployed on INET Cloud or On-Premise so sensitive data never leaves your organization.",
    ctaConnect: "Connect Workspace",
    ctaDemo: "Book Enterprise Demo",
    badges: [
      "100% INET Cloud / On-Prem Self-Host",
      "ISO/IEC 29110 · 27001 · PDPA Aligned",
      "Web + Native Mobile + Desktop",
    ],
    nav: {
      flow: "Workflow",
      pillars: "Enterprise",
      calc: "Efficiency",
      integrations: "API & MCP",
      connect: "Connect Server",
    },
    steps: [
      {
        num: "01",
        label: "Connect Teams",
        title: "Connect channels, internal knowledge, and enterprise tools",
        desc: "Bridge team channels, documents, and internal systems via MCP and APIs inside your own infrastructure with zero third-party data leakage.",
        metric: "Self-Hosted · Organization-isolated data",
      },
      {
        num: "02",
        label: "Assign Agents",
        title: "Deploy role-specific AI agents alongside human teammates",
        desc: "Configure dedicated agents for operations, document review, tracking, and support — accessible across Web, Native Mobile, and Desktop.",
        metric: "Multi-Agent · Real team collaboration",
      },
      {
        num: "03",
        label: "RBAC & Audit",
        title: "Enforce role permissions and human-in-the-loop approvals",
        desc: "Require human approval before external actions while recording every prompt, tool call, and decision in an immutable audit trail.",
        metric: "Human-in-the-loop · Immutable Audit Trail",
      },
      {
        num: "04",
        label: "Deliver with Proof",
        title: "Ship completed work with verifiable outputs and SLA tracking",
        desc: "Every completed task carries attached outputs, source trails, and turnaround metrics so leadership can measure real productivity gains.",
        metric: "Verifiable artifacts · Measurable SLA",
      },
    ],
    pillarsEyebrow: "INET-ALIGNED ENTERPRISE GOVERNANCE",
    pillarsTitle: "Four pillars for trustworthy enterprise AI adoption",
    pillarsSub:
      "Engineered from day one for Thai enterprise security, compliance alignment, and zero-training usability.",
    pillars: [
      {
        num: "01",
        title: "Sovereign AI & Data Residency",
        desc: "Self-host on Thai Sovereign Cloud (e.g. INET Cloud) or On-Premise with full control over databases and keys. Architecture aligned with ISO/IEC 29110, ISO/IEC 27001, and PDPA.",
        tags: ["INET Cloud / On-Prem", "Zero Data Leakage", "ISO 29110 / 27001 Aligned"],
      },
      {
        num: "02",
        title: "Web + Native Mobile + Desktop",
        desc: "Consistent monochrome experience across Web Workspace, Native Mobile (iOS/Android), and Desktop App so teams work seamlessly anywhere.",
        tags: ["Web Workspace", "iOS & Android Native", "Desktop App"],
      },
      {
        num: "03",
        title: "Quality, Governance & Audit Trail",
        desc: "Complete audit log of every agent command, human-in-the-loop approval gates for sensitive actions, and SLA visibility across departments.",
        tags: ["Full Command Audit", "Human-in-the-loop", "Role-Based Access"],
      },
      {
        num: "04",
        title: "Efficiency & CapEX vs OpEX Model",
        desc: "Reclaim hours lost to repetitive reporting and coordination, with flexible monthly Sovereign Cloud (OpEX) or dedicated On-Premise (CapEX) deployment.",
        tags: ["Reclaim Team Hours", "CapEX / OpEX Ready", "Multi-Department"],
      },
    ],
    calcEyebrow: "TEAM EFFICIENCY & CAPEX / OPEX ESTIMATOR",
    calcTitle: "Estimate the hours AI agents return to your team",
    calcSub: "Adjust team size and repetitive weekly hours saved to model operational impact (illustrative estimate).",
    teamLabel: "Active Team Members",
    teamUnit: "seats",
    hrsLabel: "Repetitive Hours Saved / Person / Week",
    hrsUnit: "hrs",
    rateLabel: "Average Hourly Cost",
    rateUnit: "฿/hr",
    monthlyHrs: "Estimated Hours Returned / Month",
    monthlyValue: "Estimated Monthly Productivity Value",
    annualValue: "Estimated Annual Productivity Value",
    opexBtn: "OpEX (Monthly Sovereign Cloud)",
    capexBtn: "CapEX (Self-Host / On-Prem)",
    opexDesc: "Launch quickly on Thai Sovereign Cloud and scale agents smoothly per department.",
    capexDesc: "Deploy on INET Cloud or On-Premise servers with 100% control over models and data.",
    intEyebrow: "OPEN API, MCP & WEBHOOKS",
    intTitle: "Connect internal enterprise tools via MCP & Open API",
    intSub: "Integrate securely with ERP, CRM, Git, ticketing systems, and internal databases.",
    integrations: [
      {
        title: "MCP (Model Context Protocol)",
        desc: "Connect internal tools and data sources through open MCP servers with per-agent scopes.",
      },
      {
        title: "REST API & Scoped Tokens",
        desc: "Automate workflows, manage channels, and export audit trails via scoped API tokens.",
      },
      {
        title: "Event Webhooks",
        desc: "Stream approval requests, task completions, and alerts to your enterprise monitoring stack.",
      },
    ],
    connectEyebrow: "CONNECT TO YOUR CREWDESK SERVER",
    connectTitle: "Connect to your organization's Crewdesk server",
    connectSub:
      "Enter your server address and access token to open the live Workspace, or contact Dossware for an enterprise pilot.",
    footerCopy: "Crewdesk by Dossware — Sovereign Multi-Agent Enterprise Desk",
    footerNote: "Architecture aligned with ISO/IEC 29110, ISO/IEC 27001 & PDPA",
  },
} as const;

export function EnterpriseLanding(props: { notice: string | null; onReady: () => void }) {
  const [lang, setLang] = useState<Lang>("th");
  const [stepIdx, setStepIdx] = useState(0);
  const [seats, setSeats] = useState(25);
  const [hrs, setHrs] = useState(4);
  const [rate, setRate] = useState(450);
  const [mode, setMode] = useState<"opex" | "capex">("opex");

  const [address, setAddress] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(props.notice);
  const [working, setWorking] = useState(false);

  const c = COPY[lang];
  const currentStep = c.steps[stepIdx] ?? c.steps[0];
  const monthlyHours = seats * hrs * 4;
  const monthlyValue = monthlyHours * rate;
  const annualValue = monthlyValue * 12;
  const fmt = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);

  const openWorkspace = async () => {
    setWorking(true);
    setError(null);
    saveConnection(address, token);
    const result = await checkConnection();
    setWorking(false);
    if (result === "ok") {
      props.onReady();
      return;
    }
    setError(result === "unauthorized" ? t("crewdeskWeb.connect.unauthorized") : t("crewdeskWeb.connect.failed"));
  };

  const pillarIcons = [ShieldCheck, Smartphone, Bot, Cpu];
  const intIcons = [Cpu, KeyRound, Webhook];

  return (
    <div className="min-h-screen bg-[#080808] text-[#f5f5f5] antialiased">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#080808]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-4 px-5">
          <a href="#top" className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight text-white">
            <span className="inline-grid h-7 w-7 place-items-center rounded-lg bg-[#f5f5f5] text-xs font-extrabold text-[#080808]">
              C
            </span>
            <span>Crewdesk</span>
          </a>

          <nav className="hidden items-center gap-6 text-sm text-[#a3a3a3] md:flex" aria-label="Primary">
            <a href="#flow" className="hover:text-white">
              {c.nav.flow}
            </a>
            <a href="#pillars" className="hover:text-white">
              {c.nav.pillars}
            </a>
            <a href="#calc" className="hover:text-white">
              {c.nav.calc}
            </a>
            <a href="#integrations" className="hover:text-white">
              {c.nav.integrations}
            </a>
            <a href="#connect" className="hover:text-white">
              {c.nav.connect}
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setLang(lang === "th" ? "en" : "th")}
              className="rounded-full border border-white/15 px-3 py-1.5 font-mono text-xs text-[#a3a3a3] hover:border-white/30 hover:text-white"
            >
              {lang === "th" ? "EN" : "TH"}
            </button>
            <a
              href="#connect"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f5] px-4 py-2 text-xs font-semibold text-[#080808] hover:bg-white sm:text-sm"
            >
              {c.ctaConnect}
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="border-b border-white/10 py-16 md:py-20">
          <div className="mx-auto grid max-w-[1180px] gap-10 px-5 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#0e0e0e] px-3 py-1.5 font-mono text-[11px] tracking-widest text-[#a3a3a3] uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {c.eyebrow}
              </span>
              <h1 className="mt-5 text-3xl leading-[1.08] font-bold tracking-tight text-white sm:text-5xl">{c.h1}</h1>
              <p className="mt-4 max-w-[56ch] text-base leading-relaxed text-[#a3a3a3]">{c.sub}</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href="#connect"
                  className="inline-flex items-center gap-2 rounded-full bg-[#f5f5f5] px-5 py-3 text-sm font-semibold text-[#080808] hover:bg-white"
                >
                  {c.ctaConnect}
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="mailto:paradorn3237@gmail.com"
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10"
                >
                  {c.ctaDemo}
                </a>
              </div>
              <div className="mt-6 flex flex-wrap gap-2">
                {c.badges.map((b) => (
                  <span
                    key={b}
                    className="rounded-full border border-white/10 bg-[#0e0e0e] px-3 py-1 text-xs text-[#a3a3a3]"
                  >
                    {b}
                  </span>
                ))}
              </div>
            </div>

            <div id="flow" className="rounded-2xl border border-white/10 bg-[#0e0e0e] p-5">
              <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="tablist">
                {c.steps.map((s, idx) => (
                  <button
                    key={s.num}
                    type="button"
                    role="tab"
                    aria-selected={idx === stepIdx}
                    onClick={() => setStepIdx(idx)}
                    className={
                      "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition " +
                      (idx === stepIdx
                        ? "border-[#f5f5f5] bg-[#f5f5f5] text-[#080808]"
                        : "border-white/10 bg-[#141414] text-[#a3a3a3] hover:border-white/20")
                    }
                  >
                    <span className="font-mono text-[11px] opacity-70">{s.num}</span>
                    <span className="text-xs font-semibold">{s.label}</span>
                  </button>
                ))}
              </div>
              <div className="rounded-xl border border-white/10 bg-[#141414] p-5" role="tabpanel">
                <h2 className="text-lg font-semibold text-white">{currentStep.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#a3a3a3]">{currentStep.desc}</p>
                <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 font-mono text-xs text-[#f5f5f5]">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  <span>{currentStep.metric}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="pillars" className="border-b border-white/10 py-16 md:py-20">
          <div className="mx-auto max-w-[1180px] px-5">
            <div className="max-w-2xl">
              <span className="inline-flex rounded-full border border-white/10 bg-[#0e0e0e] px-3 py-1 font-mono text-[11px] tracking-widest text-[#a3a3a3] uppercase">
                {c.pillarsEyebrow}
              </span>
              <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-4xl">{c.pillarsTitle}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#a3a3a3] sm:text-base">{c.pillarsSub}</p>
            </div>

            <div className="mt-9 grid gap-4 md:grid-cols-2">
              {c.pillars.map((item, idx) => {
                const Icon = pillarIcons[idx] ?? ShieldCheck;
                return (
                  <article
                    key={item.num}
                    className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-[#141414] text-white">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="font-mono text-xs text-[#737373]">{item.num}</span>
                    </div>
                    <h3 className="text-lg font-semibold text-white">{item.title}</h3>
                    <p className="text-sm leading-relaxed text-[#a3a3a3]">{item.desc}</p>
                    <div className="mt-auto flex flex-wrap gap-2 pt-2">
                      {item.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-white/10 bg-[#141414] px-2.5 py-1 text-xs text-[#a3a3a3]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="calc" className="border-b border-white/10 py-16 md:py-20">
          <div className="mx-auto max-w-[1180px] px-5">
            <div className="max-w-2xl">
              <span className="inline-flex rounded-full border border-white/10 bg-[#0e0e0e] px-3 py-1 font-mono text-[11px] tracking-widest text-[#a3a3a3] uppercase">
                {c.calcEyebrow}
              </span>
              <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-4xl">{c.calcTitle}</h2>
              <p className="mt-2 text-sm text-[#a3a3a3] sm:text-base">{c.calcSub}</p>
            </div>

            <div className="mt-8 grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
              <div className="space-y-5 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
                <div>
                  <div className="mb-2 flex justify-between text-sm">
                    <span>{c.teamLabel}</span>
                    <span className="font-mono font-semibold text-white">
                      {seats} {c.teamUnit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={250}
                    step={5}
                    value={seats}
                    onChange={(e) => setSeats(Number(e.target.value))}
                    className="w-full accent-[#f5f5f5]"
                  />
                </div>
                <div>
                  <div className="mb-2 flex justify-between text-sm">
                    <span>{c.hrsLabel}</span>
                    <span className="font-mono font-semibold text-white">
                      {hrs} {c.hrsUnit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={15}
                    step={1}
                    value={hrs}
                    onChange={(e) => setHrs(Number(e.target.value))}
                    className="w-full accent-[#f5f5f5]"
                  />
                </div>
                <div>
                  <div className="mb-2 flex justify-between text-sm">
                    <span>{c.rateLabel}</span>
                    <span className="font-mono font-semibold text-white">
                      ฿{fmt(rate)} {c.rateUnit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={200}
                    max={1500}
                    step={50}
                    value={rate}
                    onChange={(e) => setRate(Number(e.target.value))}
                    className="w-full accent-[#f5f5f5]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setMode("opex")}
                    className={
                      "rounded-xl border px-3 py-2.5 text-left text-xs font-semibold " +
                      (mode === "opex"
                        ? "border-[#f5f5f5] bg-[#f5f5f5] text-[#080808]"
                        : "border-white/10 bg-[#141414] text-[#a3a3a3]")
                    }
                  >
                    {c.opexBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("capex")}
                    className={
                      "rounded-xl border px-3 py-2.5 text-left text-xs font-semibold " +
                      (mode === "capex"
                        ? "border-[#f5f5f5] bg-[#f5f5f5] text-[#080808]"
                        : "border-white/10 bg-[#141414] text-[#a3a3a3]")
                    }
                  >
                    {c.capexBtn}
                  </button>
                </div>
                <p className="text-xs text-[#a3a3a3]">{mode === "opex" ? c.opexDesc : c.capexDesc}</p>
              </div>

              <div className="grid gap-3 rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
                <div className="rounded-xl border border-white/10 bg-[#141414] p-5">
                  <div className="text-xs text-[#a3a3a3]">{c.monthlyHrs}</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-white sm:text-3xl">
                    {fmt(monthlyHours)} {c.hrsUnit}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#141414] p-5">
                  <div className="text-xs text-[#a3a3a3]">{c.monthlyValue}</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-white sm:text-3xl">฿{fmt(monthlyValue)}</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#141414] p-5">
                  <div className="text-xs text-[#a3a3a3]">{c.annualValue}</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-white sm:text-3xl">฿{fmt(annualValue)}</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="integrations" className="border-b border-white/10 py-16 md:py-20">
          <div className="mx-auto max-w-[1180px] px-5">
            <div className="max-w-2xl">
              <span className="inline-flex rounded-full border border-white/10 bg-[#0e0e0e] px-3 py-1 font-mono text-[11px] tracking-widest text-[#a3a3a3] uppercase">
                {c.intEyebrow}
              </span>
              <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-4xl">{c.intTitle}</h2>
              <p className="mt-2 text-sm text-[#a3a3a3] sm:text-base">{c.intSub}</p>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {c.integrations.map((item, idx) => {
                const Icon = intIcons[idx] ?? Cpu;
                return (
                  <article key={item.title} className="rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
                    <span className="inline-grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-[#141414] text-white">
                      <Icon className="h-4 w-4" />
                    </span>
                    <h3 className="mt-4 text-base font-semibold text-white">{item.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#a3a3a3]">{item.desc}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="connect" className="py-16 md:py-20">
          <div className="mx-auto grid max-w-[1180px] gap-8 px-5 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
            <div>
              <span className="inline-flex rounded-full border border-white/10 bg-[#0e0e0e] px-3 py-1 font-mono text-[11px] tracking-widest text-[#a3a3a3] uppercase">
                {c.connectEyebrow}
              </span>
              <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-4xl">{c.connectTitle}</h2>
              <p className="mt-3 text-sm leading-relaxed text-[#a3a3a3] sm:text-base">{c.connectSub}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a
                  href="mailto:paradorn3237@gmail.com"
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/10"
                >
                  <Mail className="h-4 w-4" />
                  paradorn3237@gmail.com
                </a>
                <a
                  href="tel:0954478641"
                  className="inline-flex items-center gap-2 rounded-full bg-[#f5f5f5] px-4 py-2.5 text-sm font-semibold text-[#080808] hover:bg-white"
                >
                  <Phone className="h-4 w-4" />
                  0954478641
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0e0e0e] p-6">
              <p className="font-mono text-xs text-[#737373] uppercase">{t("crewdeskWeb.product")}</p>
              <h3 className="mt-1 text-lg font-semibold text-white">{t("crewdeskWeb.connect.title")}</h3>
              <p className="mt-1 text-sm text-[#a3a3a3]">{t("crewdeskWeb.connect.lead")}</p>

              <form
                className="mt-5 grid gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void openWorkspace();
                }}
              >
                {error ? <Alert>{error}</Alert> : null}
                <div className="grid gap-1.5">
                  <label className="text-sm font-medium text-[#d4d4d4]" htmlFor="server-address">
                    {t("crewdeskWeb.connect.address")}
                  </label>
                  <Input
                    id="server-address"
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                    placeholder={t("crewdeskWeb.connect.addressHint")}
                    className="border-white/15 bg-[#141414] text-white"
                  />
                </div>
                <div className="grid gap-1.5">
                  <label className="text-sm font-medium text-[#d4d4d4]" htmlFor="server-token">
                    {t("crewdeskWeb.connect.token")}
                  </label>
                  <Input
                    id="server-token"
                    type="password"
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                    placeholder={t("crewdeskWeb.connect.tokenHint")}
                    className="border-white/15 bg-[#141414] text-white"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={working}
                  className="rounded-full bg-[#f5f5f5] font-semibold text-[#080808] hover:bg-white"
                >
                  {working ? t("crewdeskWeb.working") : t("crewdeskWeb.connect.open")}
                </Button>
              </form>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 py-8 text-xs text-[#737373]">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3 px-5">
          <span>{c.footerCopy}</span>
          <span>{c.footerNote}</span>
        </div>
      </footer>
    </div>
  );
}
