import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { prisma } from "../src/db.js";

/** First run only: the admin account and the starting menu. */
if ((await prisma.user.count()) === 0) {
  const password = process.env.ADMIN_PASSWORD || randomBytes(9).toString("base64url");
  await prisma.user.create({ data: { username: "admin", name: "Admin", role: "ADMIN", passwordHash: await bcrypt.hash(password, 12) } });
  console.log(`Admin account created. Username: admin${process.env.ADMIN_PASSWORD ? " (password from ADMIN_PASSWORD)" : `  Password: ${password}`}`);
}
if ((await prisma.foodItem.count()) === 0) {
  const menu: { name: string; nameEn: string; category: string; unitPrice: number; icon: string }[] = JSON.parse(readFileSync(new URL("./menu.json", import.meta.url), "utf8"));
  await prisma.foodItem.createMany({ data: menu.map((f, i) => ({ ...f, nameKey: f.name.normalize("NFC").toLowerCase(), sortOrder: i + 1 })) });
  console.log(`${menu.length} foods added to the menu.`);
}
await prisma.shop.upsert({ where: { id: 1 }, create: {}, update: {} });
await prisma.$disconnect();
