export const phoneError = "Введите 10 цифр российского номера после +7.";

export function normalizePhone(value: string) {
 const phone = value.trim().replace(/[\s()\-]/g, "");
 if (/^\d{10}$/.test(phone)) return "+7" + phone;
 if (/^(?:\+7|7|8)\d{10}$/.test(phone)) return "+7" + phone.slice(-10);
 return null;
}

export function formatPhoneDigits(digits: string) {
 const local = [digits.slice(3, 6), digits.slice(6, 8), digits.slice(8)].filter(Boolean).join("-");
 return [digits.slice(0, 3), local].filter(Boolean).join(" ");
}
