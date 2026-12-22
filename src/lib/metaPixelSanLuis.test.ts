import { describe, expect, it } from "vitest";
import { isPublicPixelUrl } from "./metaPixel";

describe("Medición de la inscripción pública a San Luis", () => {
  it.each(["full", "mini"])("admite los dos accesos del formulario de %s, con la campaña", camp => {
    for (const anchor of ["#inscripcion", "#preinscripcion"]) {
      for (const host of ["reybaud-app.com", "www.reybaud-app.com"]) {
        const base = `https://${host}/san-luis-2027?utm_source=instagram&camp=${camp}`;
        expect(isPublicPixelUrl(base + anchor)).toBe(true);
        expect(isPublicPixelUrl(base + "&reserva=privada" + anchor)).toBe(false);
        expect(isPublicPixelUrl(base + "&token=privado" + anchor)).toBe(false);
        expect(isPublicPixelUrl(base + anchor + "-privado")).toBe(false);
      }
    }
  });

  it.each([
    "https://reybaud-app.com/san-luis-2027?reserva=privada#clave",
    "https://reybaud-app.com/san-luis-2027#clave",
    "https://reybaud-app.com/san-luis-2027#inscripcion?clave=privada",
    "https://reybaud-app.com/eventos/otro#inscripcion",
    "https://preview.lovable.app/san-luis-2027#inscripcion",
    "http://localhost:8080/san-luis-2027#inscripcion",
  ])("bloquea enlaces privados, otras anclas y vistas de prueba en %s", url => {
    expect(isPublicPixelUrl(url)).toBe(false);
  });
});
