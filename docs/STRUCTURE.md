# โครงสร้าง WorkPlan

`frontend/` และ `backend/` อยู่ใน repository เดียว ใช้ package.json และคำสั่ง npm จากโฟลเดอร์หลักร่วมกัน

| โฟลเดอร์ / ไฟล์ | หน้าที่ |
| --- | --- |
| frontend/index.html | โครงสร้างหน้าเว็บ |
| frontend/src/main.ts | จุดเริ่มแอปและลำดับโหลดฟีเจอร์ |
| frontend/src/services/ | การเก็บข้อมูลและบริการที่ใช้ร่วมกัน |
| frontend/src/legacy/ | ฟีเจอร์ JavaScript เดิม รอทยอยย้ายเป็น TypeScript |
| frontend/src/styles/ | CSS ของหน้าจอ; dark.css เก็บไว้แต่ยังไม่ได้โหลดใช้งาน |
| frontend/src/pwa.ts | การติดตั้งแอปและลงทะเบียน Service Worker |
| frontend/pwa/ | แม่แบบ Service Worker ที่ใช้ตอน build |
| frontend/public/ | ไอคอนและ manifest ที่คัดลอกไปยัง dist |
| backend/ | HTTP server, OAuth และคำสั่งสำหรับ AI |
| tests/ | ทดสอบ backend และหน้าจอจำลอง |
| scripts/windows/ | สคริปต์ช่วยสร้าง Desktop shortcut |
| docs/ | คู่มือและรายละเอียดโครงสร้าง |
| dist/ | ผลลัพธ์ build สร้างใหม่ได้ ไม่แก้โดยตรงและไม่เก็บใน Git |
| node_modules/ | เครื่องมือที่ npm ติดตั้ง ไม่เก็บใน Git |

ไฟล์ Start-BA-Dayplan.cmd และ Create-Desktop-Shortcut.cmd ยังอยู่ที่โฟลเดอร์หลักเพื่อให้ดับเบิลคลิกใช้งานได้เหมือนเดิม

เริ่มพัฒนา: `npm run dev` — ตรวจสอบทั้งหมด: `npm test` — สร้างเวอร์ชันใช้งาน: `npm run build` แล้ว `npm start`

ข้อมูลงานอยู่ใน localStorage ของเบราว์เซอร์ที่ http://127.0.0.1:4777 ไม่ได้อยู่ในโฟลเดอร์ซอร์สโค้ด การย้ายไฟล์ครั้งนี้ไม่เปลี่ยนตำแหน่งข้อมูล
