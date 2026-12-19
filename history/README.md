# ประวัติ XAU/USD H1

## ชุดออฟไลน์

[ejtraderLabs/historical-data](https://github.com/ejtraderLabs/historical-data/blob/fbd29b3cd85c0eea4f6e8b81c053f98fb3de22fd/XAUUSD/XAUUSDh1.csv) เผยแพร่ภายใต้ [Apache License 2.0](LICENSE.txt) รหัส Git blob `9613e63bcc0cac428f9b31adf858188e3cf7931f`

ไฟล์ XAUUSD-H1.csv.gz เป็นข้อมูลที่แปลงจากต้นทาง เลือกเวลา 2017-03-04 23:00:00 เป็นต้นไป แยกวันและเวลา ปัด OHLC ต้นทางเป็นจำนวนเต็มเซนต์แล้วหาร 100 ให้เป็น USD ต่อ 1 oz เก็บสองตำแหน่ง ตัดปริมาณออก และบีบอัดด้วย gzip ไม่ปรับเขตเวลาหรือเติมราคาในช่วงที่หายไป ตัวอ่านตัดบรรทัดข้อมูลสุดท้ายออก เผื่อบันทึกระหว่างแท่งยังเปิดอยู่

SHA-256 หลังคลาย gzip เป็น `beb3f30266fcc0aa547aa498ff5f843d7a639868c2f884cb641a337f7a224de2`

## แหล่งเสริมทางอินเทอร์เน็ต

[FeziweMelvin/XAUUSD-Gold-Price](https://github.com/FeziweMelvin/XAUUSD-Gold-Price/blob/310bc3cdd7e55bc338c1f55738abab92aa745d0a/XAU_1h_data.csv) รหัส Git blob `a389192bd9f611ea096ee4336755fb62f5cb8eb2`

ระบบอ่านจาก GitHub เฉพาะเมื่อเลือกแหล่งนี้ เลือกตั้งแต่ 2020.06.06 แยกวันเวลา เพิ่มวินาทีเป็น 00 คงราคา USD ตามต้นทาง ตัดปริมาณออก ตรวจ SHA-256 ของ CSV ที่แปลงแล้วก่อนนำเข้า และตัดแท่งสุดท้ายออกเช่นเดียวกัน ไม่บันทึกข้อมูลชุดนี้ลง Git

SHA-256 หลังแปลงเป็น `451e06e6d1258d73d3c97254b9220f1864bfded76ac762b090212fab088a7025`

แหล่งทั้งสองเป็นประวัติสาธารณะสำหรับวิจัย อาจมีเขตเวลาและเงื่อนไขต่างจากโบรกเกอร์ของคุณ ระบบสมมติว่า OHLC เป็น Bid และใช้ Spread ตามที่กรอก ไม่มีข้อมูล Bid/Ask ราย tick
