import asyncio, subprocess, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
EV = sys.argv[1]
S = Path(__file__).parent / "screenshots"; S.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=20_000)
B = "http://localhost:8080"
fx = lambda a: subprocess.run([sys.executable, str(Path(__file__).parent / "fixtures.py"), a], check=True)
NAME = "Ir a la inscripción (abre en una nueva pestaña)"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        for tag, vp, extra in [("celular", {"width": 390, "height": 844}, {"is_mobile": True, "has_touch": True}), ("escritorio", {"width": 1280, "height": 1800}, {})]:
            ctx = await signed_in_context(b, viewport=vp, **extra)
            await ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=B)
            page = await ctx.new_page()
            page.on("pageerror", lambda e: print("PAGEERROR:", e))
            try:
                for where, url, art_name in [("lista", f"{B}/alumno/beneficios", "ebdemo Gran Fondo Ficticio"), ("ficha", f"{B}/eventos/{EV}", "Beneficio de alumno: ebdemo Gran Fondo Ficticio")]:
                    await page.goto(url, wait_until="domcontentloaded")
                    art = page.get_by_role("article", name=art_name, exact=True)
                    await expect(art).to_be_visible()
                    link = art.get_by_role("link", name=NAME, exact=True)
                    await expect(link).to_have_attribute("href", "https://example.com/inscripcion")
                    await expect(link).to_have_attribute("target", "_blank"); await expect(link).to_have_attribute("rel", "noopener noreferrer")
                    bb = await link.bounding_box(); assert bb["height"] >= 44, bb
                    await art.get_by_role("button", name="Copiar código FICTICIO-100 (100 km)", exact=True).click()
                    await expect(art.get_by_role("status")).to_have_text("Código copiado")
                    assert len(ctx.pages) == 1, "copiar abrió una pestaña"
                    async with ctx.expect_page() as pi:
                        await (link.tap() if extra else link.click())
                    newp = await pi.value
                    await newp.wait_for_url("https://example.com/**")
                    print("   nueva pestaña:", repr(newp.url))
                    assert newp.url.startswith("https://example.com/"), newp.url
                    assert "FICTICIO" not in newp.url
                    assert await newp.evaluate("window.opener === null"), "la pestaña nueva conserva acceso a la app"
                    assert page.url == url and not page.is_closed()
                    await expect(art.get_by_text("FICTICIO-100", exact=True)).to_be_visible()
                    await newp.close(); await page.bring_to_front()
                    clip = await page.evaluate("navigator.clipboard.readText()"); assert clip == "FICTICIO-100", repr(clip)
                    print(f"{tag}/{where} ok: abre {newp.url} en pestaña aparte, la app sigue en {page.url.replace(B,'')}, portapapeles = {clip}")
                fx("nolink")
                for where, url, art_name in [("lista", f"{B}/alumno/beneficios", "ebdemo Gran Fondo Ficticio"), ("ficha", f"{B}/eventos/{EV}", "Beneficio de alumno: ebdemo Gran Fondo Ficticio")]:
                    await page.goto(url, wait_until="domcontentloaded")
                    art = page.get_by_role("article", name=art_name, exact=True)
                    await expect(art.get_by_text("Inscripción no disponible por el momento")).to_be_visible()
                    await expect(art.get_by_role("link", name="Ir a la inscripción")).to_have_count(0)
                    await expect(art.get_by_text("FICTICIO-100", exact=True)).to_be_visible()
                await art.screenshot(path=str(S / f"{tag}-sin-enlace.png"))
                print(f"{tag} ok: sin enlace válido no hay botón activo y se avisa, en lista y ficha")
                fx("link")
                if tag == "celular":
                    await page.goto(f"{B}/alumno/beneficios", wait_until="domcontentloaded")
                    await page.get_by_role("article").first.screenshot(path=str(S / "celular-cta.png"))
            except Exception:
                fx("link"); print("FAILED at", page.url); print((await page.locator("body").aria_snapshot())[:3000]); await page.screenshot(path=str(S / "failure.png")); raise
            await ctx.close()
        await b.close()
asyncio.run(main())
