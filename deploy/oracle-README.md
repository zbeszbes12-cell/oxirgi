# Oracle Cloud Always Free — to'liq qo'llanma

Bu qo'llanma **umrbod bepul** Oracle Cloud serverida saytni doimiy ishlatish uchun.
Yakunda siz `https://<server-ip>.sslip.io` ko'rinishidagi havola olasiz (domen sotib
olish shart emas, HTTPS avtomatik).

> Ro'yxatdan o'tish uchun karta kerak — Oracle uni **tekshirish uchun** ishlatadi
> (odatda $1 vaqtincha ushlanadi va qaytariladi). Always Free resurslar uchun pul yechilmaydi.

## 1. Hisob ochish

1. https://signup.cloud.oracle.com → **Sign up**.
2. Davlat: **Uzbekistan**. Email va telefonni tasdiqlang.
3. **Home Region**: **Frankfurt (eu-frankfurt-1)** yoki **Dubai (me-dubai-1)** ni tanlang.
   Diqqat: bu tanlov keyin o'zgartirilmaydi.
4. Karta ma'lumotlarini kiriting (verification uchun).
5. Hisob tayyor bo'lishini kuting (odatda 5–30 daqiqa, ba'zan bir necha soat).

## 2. Bepul VM yaratish

Oracle konsolida: **Compute → Instances → Create instance**.

| Maydon | Qiymat |
|---|---|
| Name | `texnoqurilma` |
| Image | **Canonical Ubuntu 24.04** (yoki 22.04) |
| Shape | **Ampere → VM.Standard.A1.Flex**, 2–4 OCPU, 12–24 GB RAM |
| Boot volume | 50–100 GB (200 GB bepul limit ichida) |
| Public IPv4 | **Assign a public IPv4 address** = Yes |
| SSH keys | **Paste public key** — men yuborgan kalitni qo'ying |

Agar **"Out of host capacity"** chiqsa: boshqa Availability Domain (AD-1/AD-2/AD-3)
ni tanlang yoki 10–30 daqiqadan keyin qayta urinib ko'ring. Zaxira variant:
`VM.Standard.E2.1.Micro` (AMD, 1 GB RAM) — bu sayt uchun yetadi.

VM yaratilgach, **Public IP address** ni nusxalab menga yuboring.

## 3. Tarmoq portlarini ochish

**Networking → Virtual Cloud Networks → <VCN> → Security Lists → Default Security List
→ Add Ingress Rules**:

| Source | Protocol | Destination Port |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

(22-port odatda allaqachon ochiq.)

## 4. O'rnatish (men bajaraman)

IP manzilni yuborganingizdan keyin men serverga ulanib quyidagini ishga tushiraman:

```bash
sudo bash deploy/oracle-setup.sh
```

Skript hammasini qiladi: Node.js 24, Caddy HTTPS, systemd, firewall, admin paroli.

## 5. Ma'lumotlarni ko'chirish (men bajaraman)

Lokal kompyuterda:
```bash
npm run pack-data          # texnoqurilma-data.tar.gz (~200 MB)
```
So'ng serverga yuklab, `data/` ichiga ochaman va xizmatni qayta ishga tushiraman.
Shundan keyin 1000 ta mahsulot va rasmlar jonli saytda ko'rinadi.

## 6. Tekshirish

- `https://<ip>.sslip.io/healthz` → `{"ok":true}`
- `https://<ip>.sslip.io/admin` → email + admin parol
- Parol serverdagi `/opt/texnoqurilma/.admin-password.txt` faylida ham saqlanadi

## Yangilash / boshqarish

```bash
sudo systemctl status texnoqurilma     # holat
sudo systemctl restart texnoqurilma    # qayta ishga tushirish
sudo journalctl -u texnoqurilma -f     # loglar
cd /opt/texnoqurilma && sudo git pull && sudo systemctl restart texnoqurilma
```

## Eslatmalar

- **Public IP** ni "Reserved" qilsangiz, VM to'xtatilsa ham manzil o'zgarmaydi
  (Networking → Reserved Public IPs). Aks holda stop/startdan keyin IP o'zgarishi mumkin.
- Doimiy zaxira: `npm run backup` → `data/backups/`.
- HTTPS ishlamasa: 80/443 VCN qoidalarini va `journalctl -u caddy -n 50` ni tekshiring.
- `BASE_URL` ni o'zgartirsangiz (masalan o'z domeningiz), `.env` ni tahrirlab
  `sudo systemctl restart texnoqurilma` qiling va Caddyfile'dagi domenni yangilang.
