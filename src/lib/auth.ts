import { cookies } from "next/headers";
import { db } from "./db";
import { hash, randomToken, verifyPassword, passwordHash } from "./crypto";
import { AppError } from "./errors";
const cookieName = "winter_session";
const dummy = passwordHash("unused-timing-placeholder-password");
export async function login(username: string, password: string) {
 const organizer = await db.organizer.findUnique({ where: { username } });
 const valid = verifyPassword(password, organizer?.passwordHash || dummy);
 if (!valid || !organizer?.active) throw new AppError(401, "Неверный логин или пароль.");
 const token = randomToken();
 const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
 await db.session.create({ data: { tokenHash: hash(token), organizerId: organizer.id, expiresAt } });
 (await cookies()).set(cookieName, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", expires: expiresAt });
}
export async function requireOrganizer() {
 const token = (await cookies()).get(cookieName)?.value;
 if (!token) throw new AppError(401, "Войдите в кабинет.");
 const session = await db.session.findUnique({ where: { tokenHash: hash(token) }, include: { organizer: true } });
 if (!session || session.expiresAt <= new Date() || !session.organizer.active) throw new AppError(401, "Сессия истекла. Войдите снова.");
 return session.organizer;
}
export async function logout() {
 const jar = await cookies(); const token = jar.get(cookieName)?.value;
 if (token) await db.session.deleteMany({ where: { tokenHash: hash(token) } });
 jar.delete(cookieName);
}
