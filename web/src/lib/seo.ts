import { useEffect } from "react";

/**
 * SEO por página para la SPA (#109): title, meta description, canonical, Open Graph
 * y datos estructurados schema.org (JSON-LD). Google renderiza JS, así que lee lo que
 * se inyecta aquí. Al desmontar la página se quitan los JSON-LD para no mezclarlos
 * con los de otra ruta.
 */

export const SITE_URL = "https://www.allatyou.com";

/** Datos de la empresa reutilizados en todos los JSON-LD. */
export const ORGANIZATION_LD = {
  "@type": "AutoRental",
  "@id": `${SITE_URL}/#organization`,
  name: "AllAtYou Renting",
  legalName: "AllAtYou Renting S.A.S",
  taxID: "901.995.593",
  url: SITE_URL,
  logo: `${SITE_URL}/favicon.svg`,
  telephone: "+57 311 373 8912",
  areaServed: [
    { "@type": "City", name: "Cali" },
    { "@type": "AdministrativeArea", name: "Valle del Cauca" },
  ],
  address: {
    "@type": "PostalAddress",
    addressLocality: "Cali",
    addressRegion: "Valle del Cauca",
    addressCountry: "CO",
  },
  sameAs: [
    "https://www.instagram.com/allatyourenting/",
    "https://www.facebook.com/profile.php?id=61587315881723",
    "https://www.tiktok.com/@allatyourenting",
  ],
};

export interface FaqEntry {
  question: string;
  answer: string;
}

export function faqPageLd(faqs: FaqEntry[]) {
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}

interface SeoOptions {
  title: string;
  description: string;
  /** Ruta absoluta dentro del sitio, ej. "/assistance". */
  path: string;
  /** Nodos schema.org; se publican juntos en un @graph. */
  jsonLd?: object[];
}

function setMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

export function useSeo({ title, description, path, jsonLd }: SeoOptions) {
  // Serializado para que el efecto solo corra si el contenido cambia.
  const ld = jsonLd ? JSON.stringify({ "@context": "https://schema.org", "@graph": jsonLd }) : null;

  useEffect(() => {
    const url = `${SITE_URL}${path}`;
    const previousTitle = document.title;
    document.title = title;
    setMeta("name", "description", description);
    setMeta("property", "og:title", title);
    setMeta("property", "og:description", description);
    setMeta("property", "og:url", url);
    setMeta("property", "og:type", "website");
    setMeta("property", "og:locale", "es_CO");
    setMeta("property", "og:site_name", "AllAtYou");
    setMeta("name", "twitter:card", "summary");
    setMeta("name", "twitter:title", title);
    setMeta("name", "twitter:description", description);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = url;

    let script: HTMLScriptElement | null = null;
    if (ld) {
      script = document.createElement("script");
      script.type = "application/ld+json";
      script.dataset.seo = path;
      script.textContent = ld;
      document.head.appendChild(script);
    }
    return () => {
      script?.remove();
      document.title = previousTitle;
    };
  }, [title, description, path, ld]);
}
