import { test, expect } from "@playwright/test";
test("demo booking, manual confirmation example and printable ticket", async ({ page }) => {
 await page.goto("/"); await expect(page.getByRole("heading",{level:1})).toContainText("Камерный вечер");
 await page.getByRole("button",{name:"Забронировать место",exact:true}).first().click();
 const dialog = page.getByRole("dialog"); await expect(dialog).toBeVisible();
 await expect(dialog.getByLabel("Как к вам обращаться")).toHaveAttribute("readonly","");
 await expect(dialog.locator('input[type="checkbox"]').first()).not.toBeChecked();
 await dialog.getByRole("button",{name:"Увеличить количество"}).click(); await expect(dialog).toContainText("2 998".replace(" "," "));
 await dialog.getByLabel("Фигурка для гостя 1").selectOption("hagrid"); await dialog.getByLabel("Фигурка для гостя 2").selectOption("harry");
 await dialog.locator('input[type="checkbox"]').nth(0).check(); await dialog.locator('input[type="checkbox"]').nth(1).check();
 await dialog.getByRole("button",{name:"Посмотреть демобронирование"}).click(); await expect(page).toHaveURL(/order\/demo\?guests=2/); await expect(page.locator(".order-grid")).toContainText("Хагрид × 1, Гарри × 1");
 await page.getByRole("button",{name:"Демо: я оплатил"}).click(); await expect(page.getByRole("heading",{name:"Перевод на проверке"})).toBeVisible();
 await page.getByRole("button",{name:"Демо: показать подтверждённый билет"}).click();
 await expect(page.getByRole("article",{name:"Электронный билет"})).toContainText("WM-DEMO01"); await expect(page.locator(".ticket")).toContainText("Хагрид × 1, Гарри × 1");
 await page.emulateMedia({media:"print"}); await expect(page.locator(".ticket")).toBeVisible();
});
test("admin search and bounded per-person attendance", async ({page}) => {
 await page.goto("/admin"); await page.getByLabel("Найти заказ").fill("WM-DEMO02"); await page.getByRole("button",{name:"WM-DEMO02",exact:true}).click();
 await page.getByRole("button",{name:"Отметить участника",exact:true}).click(); await expect(page.locator(".attendance-control")).toContainText("2 из 3");
 await page.getByRole("button",{name:"Отметить участника",exact:true}).click(); await expect(page.getByRole("button",{name:"Отметить участника",exact:true})).toBeDisabled();
 await page.getByRole("button",{name:"Отменить ошибочную отметку"}).click(); await expect(page.locator(".attendance-control")).toContainText("2 из 3");
});
test("demo API refuses real-data collection; legal pages exist", async ({request}) => {
 const response = await request.post("/api/booking",{data:{name:"must not be saved"}}); expect(response.status()).toBe(503);
 for(const path of ["/privacy","/consent","/terms","/refund","/contacts"]) expect((await request.get(path)).status()).toBe(200);
 expect((await request.get("/api/admin/orders")).status()).toBe(503);
});
for (const width of [320,375,768,1440]) test("responsive layout at "+width+"px",async({page})=>{
 await page.setViewportSize({width,height:900}); await page.goto("/"); await page.evaluate(()=>document.fonts.ready);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
 await expect(page.getByRole("heading",{level:1})).toBeVisible();
 await page.evaluate(async () => { for (const img of document.querySelectorAll("img")) { img.loading = "eager"; await img.decode().catch(() => {}); } });
 await page.screenshot({path:"artifacts/home-"+width+".png",fullPage:true});
});
test("dialog closes with Escape and FAQ works",async({page})=>{
 await page.goto("/"); const button=page.getByRole("button",{name:"Забронировать место",exact:true}).first();
 await button.click(); await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).not.toBeVisible();
 await page.getByText("Нужно ли уметь рисовать?",{exact:true}).click(); await expect(page.locator("details[open]")).toContainText("важен процесс");
});
test("organizer saves figurines before confirming and refund restores stock", async ({page}) => {
 await page.goto("/admin");
 const inventory = page.locator("section").filter({has:page.getByRole("heading",{name:"Остатки фигурок",exact:true})});
 await expect(inventory).toContainText("Рон: 6 из 8");
 await page.getByRole("button",{name:"WM-DEMO01",exact:true}).click();
 await page.getByLabel("Фигурка для гостя 1").selectOption("ron");
 await expect(page.getByRole("button",{name:"Подтвердить оплату",exact:true})).toBeDisabled();
 await page.getByRole("button",{name:"Сохранить выбор",exact:true}).click();
 await expect(inventory).toContainText("Рон: 6 из 8");
 await page.getByRole("button",{name:"Подтвердить оплату",exact:true}).click();
 const form = page.locator("#order-details form");
 await form.locator('input[type="checkbox"]').check();
 await form.getByRole("button",{name:"Подтвердить оплату",exact:true}).click();
 await expect(inventory).toContainText("Рон: 5 из 8");
 await expect(inventory).toContainText("Гарри: 6 из 7");
 await page.getByRole("button",{name:"Подтвердить возврат",exact:true}).click();
 await form.locator('input[type="checkbox"]').check();
 await form.getByRole("button",{name:"Подтвердить возврат",exact:true}).click();
 await expect(inventory).toContainText("Рон: 6 из 8");
 await expect(inventory).toContainText("Гарри: 7 из 7");
});
