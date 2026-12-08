// «Nos acompañan» de /conecta. Configuración aislada y editable: no hay módulo de sponsors en administración.
// Reglas: solo logos oficiales (archivo existente o tomado del sitio oficial) y enlaces verificados.
// Sin logo => se muestra el nombre tipográfico; sin enlace => no es clickeable.
import scottLogo from "@/assets/email/scott-sports-logo-white.png.asset.json";
import santiniLogo from "@/assets/sponsors/santini-logo.png.asset.json";

export interface ConectaSponsor {
  name: string;
  /** Logo oficial; null mientras no haya archivo aprobado. */
  logoUrl: string | null;
  /** true si el archivo es oscuro de un solo color y hay que mostrarlo en blanco sobre el fondo negro. */
  invertToWhite?: boolean;
  /** Sitio oficial verificado; null si todavía no está confirmado. */
  url: string | null;
}

export const CONECTA_SPONSORS: ConectaSponsor[] = [
  { name: "Scott", logoUrl: scottLogo.url, url: "https://www.scott-sports.com/" },
  { name: "Santini", logoUrl: santiniLogo.url, invertToWhite: true, url: "https://santinicycling.com.ar/" },
  { name: "Bont Cycling", logoUrl: null, url: "https://bontcycling.com/" },
  { name: "Classique", logoUrl: null, url: null },
];
