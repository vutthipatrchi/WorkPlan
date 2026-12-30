# โครงสร้าง WorkPlan

Frontend ใช้ Vanilla TypeScript + Vite + Tailwind CSS ส่วน backend เป็น Node.js ทั้งสองส่วนอยู่ใน repository เดียว ใช้ package.json และคำสั่ง npm จากโฟลเดอร์หลัก

```text
frontend/
├── index.html
├── public/                         ไอคอนและ manifest
├── pwa/service-worker.template.js  แม่แบบระบบออฟไลน์ตอน build
└── src/
    ├── main.ts                    เริ่มแอปและเชื่อมฟีเจอร์
    ├── pwa.ts                     ปุ่มติดตั้งและ Service Worker
    ├── features/
    │   ├── planner/
    │   │   ├── planner.ts         ฟอร์ม เหตุการณ์ และนำเข้า–ส่งออก
    │   │   ├── planner-view.ts    แสดงตารางและรายการงาน
    │   │   ├── task-row.ts        แถวงานในตาราง
    │   │   └── planner.css
    │   ├── projects/
    │   │   ├── projects.ts        โปรเจกต์และเรื่องติดตาม
    │   │   ├── projects-view.ts   รายชื่อ รายละเอียด เรื่องที่รอ และรายงาน
    │   │   ├── project-log.ts     โน้ตของโปรเจกต์และเวลาที่งานเสร็จ
    │   │   ├── members.ts         ผู้เกี่ยวข้องและบทบาทในโปรเจกต์
    │   │   └── projects.css
    │   ├── dashboard/
    │   │   ├── dashboard.ts       สัดส่วนต่อคน และใครดูแลโปรเจกต์ไหน
    │   │   ├── summary.ts         ข้อความที่ส่งให้ Claude และผลสรุปภาพรวม
    │   │   └── dashboard.css
    │   ├── portfolio/
    │   │   ├── portfolio.ts       ร่าง แก้ และพิมพ์ portfolio จากโปรเจกต์
    │   │   └── portfolio.css
    │   └── email/
    │       └── email.ts           สร้างร่างงานจากข้อความอีเมล
    ├── components/                dialog และ toast ที่ใช้ร่วมกัน
    ├── services/
    │   └── storage.ts             อ่าน–เขียน localStorage
    ├── state/
    │   └── workspace.ts           ข้อมูลงานและสถานะหน้าจอร่วมกัน
    ├── types/
    │   ├── workspace.ts           Task, Project, Followup และ Draft
    │   └── constants.ts           หมวดงานและป้ายสถานะ
    ├── utils/
    │   ├── date.ts                วันที่และเวลา
    │   ├── dom.ts                 เลือก element, อ่านฟอร์ม, escape ข้อความ
    │   └── validation.ts          ตรวจข้อมูลที่รับจากภายนอก
    └── styles/                    CSS กลางและ Tailwind entry
```

## ลำดับการทำงาน

1. index.html โหลด src/main.ts
2. main.ts โหลดข้อมูลเข้า state แล้วเรียก initialize ของแต่ละฟีเจอร์เพื่อผูก event handlers
3. เมื่อกดบันทึก ฟีเจอร์ตรวจข้อมูลและแก้ workspace จากนั้นเรียก save และ render หน้าจอที่เกี่ยวข้อง
4. services/storage.ts เก็บข้อมูลโดยใช้ key เดิม ba-dayplan-v1
5. ข้อมูลออกจากเครื่องทางเดียว คือเมื่อผู้ใช้กดส่งในสรุปภาพรวมงาน summary.ts เรียก POST /api/summary แล้ว backend/claude.mjs ส่งต่อให้ Claude

state/workspace.ts มี workspace สำหรับ tasks/projects/followups/sample และ workspaceUI สำหรับ anchor/mode/todayOnly/currentPage ไม่มีระบบ reactive อัตโนมัติ ผู้พัฒนาต้องเรียก render หลังเปลี่ยนข้อมูล

ไม่มีสคริปต์ global ใน src/legacy แล้ว ทุกฟีเจอร์ import สิ่งที่ต้องใช้อย่างชัดเจน และตรวจด้วย TypeScript strict ก่อน build

## ควรแก้ไฟล์ไหน

- เพิ่มพฤติกรรมตาราง: features/planner/planner.ts
- เปลี่ยนวิธีแสดงรายการงาน: features/planner/planner-view.ts
- เพิ่ม field ของข้อมูล: types/workspace.ts แล้วแก้ฟอร์มและ utils/validation.ts ให้สอดคล้องกัน
- เพิ่ม endpoint: backend/server.mjs
- เปลี่ยนการบันทึกข้อมูล: services/storage.ts
- เปลี่ยนสีหรือระยะห่างร่วมกัน: styles/ หรือ Tailwind classes ใน HTML/templates

## Tailwind และ CSS

styles/app.css เป็นจุดรวม CSS โดยเรียง theme → สไตล์ของแอปใน layer app → utilities

ไม่เปิด Preflight เพราะ base.css กำหนดค่าเริ่มต้นของฟอร์มและ dialog เอง base.css เก็บตัวแปรสี ปุ่ม ฟอร์ม และ dialog ส่วน shell.css เก็บแถบบนและโครงหน้า CSS เฉพาะฟีเจอร์อยู่ข้างโค้ดฟีเจอร์

หลักการใช้สี: สีน้ำเงินใช้กับจุดที่กดได้ สีแดงใช้กับเรื่องที่ติดขัดหรือเลยกำหนด นอกนั้นใช้ดำและเทา

ตัวอย่าง `class="flex items-center gap-3"` ใช้เรียงแนวนอน จัดกึ่งกลางแนวตั้ง และเว้นช่องว่าง เขียนชื่อคลาสให้ครบในซอร์ส เช่น `done ? 'text-green-700' : 'text-gray-700'` แทนการประกอบชื่อคลาสจากข้อความย่อย เพื่อให้ Tailwind ตรวจพบ

## ส่วนอื่นของโปรเจกต์

- backend/server.mjs: HTTP server สำหรับเปิดแอปบนเครื่องนี้
- backend/claude.mjs: คำสั่งที่ให้ Claude สรุป รุ่นที่ใช้ และข้อความเมื่อผิดพลาด
- .env: API key ของ Claude ไม่เก็บใน Git ดูตัวอย่างใน .env.example
- tests/: ทดสอบ backend และ DOM จำลอง ครอบคลุมงาน โปรเจกต์ อีเมล สำรองข้อมูล และออฟไลน์
- scripts/windows/: ตัวช่วยสร้าง Desktop shortcut
- docs/: คู่มือ
- dist/: ผล build สร้างใหม่ได้ ไม่แก้โดยตรงและไม่เก็บใน Git
- node_modules/: dependencies ที่ npm ติดตั้ง ไม่เก็บใน Git

ไฟล์ Start-BA-Dayplan.cmd และ Create-Desktop-Shortcut.cmd อยู่ที่โฟลเดอร์หลักเหมือนเดิม

เริ่มพัฒนา: `npm run dev` — ตรวจทั้งหมด: `npm test` — ใช้งานเวอร์ชัน build: `npm run build` แล้ว `npm start`

ข้อมูลยังอยู่ใน localStorage ของเบราว์เซอร์ที่ http://127.0.0.1:4777 การจัดโครงสร้างไม่เปลี่ยน key หรือ origin หากข้อมูลที่บันทึกไม่ผ่านการตรวจ แอปหยุดเริ่มต้นและไม่เขียนข้อมูลตัวอย่างทับข้อมูลเดิม
