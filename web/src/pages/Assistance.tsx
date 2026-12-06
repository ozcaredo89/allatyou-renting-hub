import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  FileSearch,
  Gift,
  Handshake,
  HeartHandshake,
  MessageCircle,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  Wrench,
  Zap,
} from "lucide-react";
import AssistanceCheckout from "../components/AssistanceCheckout";
import { CHECKOUT_PLAN_IDS, type CheckoutPlanId } from "../constants/assistanceCheckout";
import { ORGANIZATION_LD, SITE_URL, faqPageLd, useSeo, type FaqEntry } from "../lib/seo";

const WA_BASE = "https://wa.me/573238035356?text=";
const WA_GENERAL_LINK = `${WA_BASE}${encodeURIComponent(
  "Hola, quiero información sobre los planes de Asistencia Vehicular AllAtYou (Oferta de Navidad)."
)}`;

interface Plan {
  id: string;
  name: string;
  price: string;
  priceSuffix: string;
  dailyPrice?: string;
  icon: React.ReactNode;
  benefits: string[];
  highlight?: boolean;
  badge?: string;
  isGiftable?: boolean;
}

const PLANS: Plan[] = [
  {
    id: "vip",
    name: "Asistencia VIP",
    price: "$375.000",
    priceSuffix: "/ mes",
    dailyPrice: "≈ $12.500/día",
    icon: <Star className="w-6 h-6" />,
    highlight: true,
    badge: "🎄 El favorito de Navidad",
    isGiftable: true,
    benefits: [
      "Asistencia de grúa",
      "4 lavadas al mes (1 detallada)",
      "Revisión de multas",
      "Recordatorio de SOAT y Tecnomecánica",
      "Alineación y balanceo (cada 4 meses)",
      "Revisión de niveles de aceite",
      "Revisión de amortiguación y ruidos",
      "Calibración de ruedas",
    ],
  },
  {
    id: "basico",
    name: "Plan Básico / Preventivo",
    price: "$180.000",
    priceSuffix: "/ mes",
    dailyPrice: "≈ $6.000/día",
    icon: <ShieldCheck className="w-6 h-6" />,
    isGiftable: true,
    benefits: [
      "Atención presencial en carretera",
      "Apoyo en accidentes",
      "1 Lavada sencilla",
      "Gestión de Reparaciones",
      "Revisión semanal de multas",
      "Recordatorios automáticos de legales",
    ],
  },
  {
    id: "sos",
    name: "Plan SOS / Asistencia en Vía",
    price: "$75.000",
    priceSuffix: "/ mes",
    dailyPrice: "≈ $2.500/día",
    icon: <Zap className="w-6 h-6" />,
    badge: "🚨 Esencial",
    isGiftable: true,
    benefits: [
      "Asistencia de grúa (pago adicional por distancia)",
      "Atención presencial en carretera",
      "Asistencia en choque",
      "Paso de corriente",
      "Cambio de llanta",
      "Apertura de puertas",
      "Revisión de multas",
    ],
  },
  {
    id: "flotas",
    name: "Asistencia para Flotas",
    price: "$11.900",
    priceSuffix: "diario / vehículo",
    icon: <Truck className="w-5 h-5" />,
    benefits: [
      "Revisión de multas",
      "Revisión periódica de vehículos",
      "Monitoreo en mapa",
      "Entrevista con visita domiciliaria (cobro único ingreso $100.000)",
      "Asistencia de grúa (pago adicional por distancia)",
    ],
  },
  {
    id: "socio",
    name: "Plan Socio AllAtYou",
    price: "50%",
    priceSuffix: "comisión sobre alquileres",
    icon: <Handshake className="w-5 h-5" />,
    benefits: [
      "Gestión de entrega y recepción a locatarios",
      "Revisión de inventario de daños (check-in / check-out)",
      "Reporte mensual de rentabilidad y mantenimientos",
    ],
  },
];

const FAQS: FaqEntry[] = [
  {
    question: "¿La asistencia funciona de madrugada?",
    answer: "Sí. Nuestra asistencia para emergencias en carretera opera 24/7 para que nunca te quedes tirado, sin importar la hora.",
  },
  {
    question: "¿Los planes tienen cláusula de permanencia?",
    answer: "Para nada. Nuestros planes mensuales no tienen ataduras; puedes cancelar o pausar tu suscripción en cualquier momento.",
  },
  {
    question: "¿El plan cubre el costo de los repuestos?",
    answer: "No. Los planes cubren toda la gestión, coordinación y diagnósticos. Los repuestos y mano de obra de asistencia los asume el cliente, pero usamos nuestra red de aliados para conseguirlos a precio justo y sin sobrecostos.",
  },
  {
    question: "¿Puedo regalar un plan?",
    answer: "Sí. Puedes contratar cualquier plan B2C (SOS, Básico o VIP) a nombre de tu pareja, tus papás o un familiar. Al contratar marca “Es un regalo de Navidad” y escribe el nombre y celular de quien lo recibe; nosotros le damos la bienvenida.",
  },
  {
    question: "¿Cómo pago?",
    answer: "Tocas “Contratar ahora”, envías el valor por Nequi o a nuestra llave Bre-B desde cualquier banco en Colombia y subes la captura del comprobante. Sin tarjeta de crédito. Te llega un correo apenas lo confirmamos.",
  },
  {
    question: "¿Desde cuándo quedo cubierto?",
    answer: "Quedas cubierto desde la confirmación del pago. Apenas validamos tu transferencia activamos tu vehículo y tu línea de atención 24/7.",
  },
];

/** Datos estructurados schema.org de /assistance (#109): servicio con sus planes y precios, FAQ y migas. */
function buildAssistanceLd() {
  const pageUrl = `${SITE_URL}/assistance`;
  const offers = PLANS.filter((p) => p.price.startsWith("$")).map((p) => {
    const isDaily = p.priceSuffix.includes("diario");
    return {
      "@type": "Offer",
      name: p.name,
      description: p.benefits.join(", "),
      price: Number(p.price.replace(/\D/g, "")),
      priceCurrency: "COP",
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: Number(p.price.replace(/\D/g, "")),
        priceCurrency: "COP",
        unitCode: isDaily ? "DAY" : "MON",
        referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: isDaily ? "DAY" : "MON" },
      },
      availability: "https://schema.org/InStock",
      url: `${pageUrl}#precios`,
      seller: { "@id": ORGANIZATION_LD["@id"] },
    };
  });
  return [
    ORGANIZATION_LD,
    {
      "@type": "Service",
      "@id": `${pageUrl}#service`,
      name: "Asistencia vehicular AllAtYou",
      serviceType: "Asistencia en vía y gestión vehicular",
      description:
        "Planes de asistencia vehicular 24/7 en Cali y el Valle del Cauca: grúa, paso de corriente, cambio de llanta, apoyo en accidentes, revisión de multas y recordatorios de SOAT y Tecnomecánica. Sin permanencia.",
      provider: { "@id": ORGANIZATION_LD["@id"] },
      areaServed: ORGANIZATION_LD.areaServed,
      url: pageUrl,
      hasOfferCatalog: {
        "@type": "OfferCatalog",
        name: "Planes de asistencia vehicular",
        itemListElement: offers,
      },
    },
    faqPageLd(FAQS),
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "AllAtYou", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Asistencia vehicular", item: pageUrl },
      ],
    },
  ];
}

const ASSISTANCE_LD = buildAssistanceLd();

interface AssistanceProps {
  onBuy?: (planId: string) => void;
}

/** Fallback por WhatsApp para planes sin pago en línea (Flotas, Socio). */
function defaultBuyHandler(planId: string) {
  const plan = PLANS.find((p) => p.id === planId);
  const planLabel = plan ? plan.name : planId;
  const text = `Hola, quiero contratar el ${planLabel} de AllAtYou (Oferta de Navidad).`;
  window.open(`${WA_BASE}${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
}

function getChristmasCountdown() {
  const now = new Date();
  const target = new Date(now.getFullYear(), 11, 31, 23, 59, 59);
  const diff = Math.max(0, target.getTime() - now.getTime());
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  return { days, hours, minutes };
}

export default function Assistance({ onBuy }: AssistanceProps) {
  useSeo({
    title: "Asistencia vehicular 24/7 en Cali desde $2.500/día | AllAtYou",
    description:
      "Grúa, paso de corriente, cambio de llanta, apoyo en accidentes y revisión de multas en Cali y el Valle. Planes desde $75.000/mes, sin permanencia. Regálalo esta Navidad.",
    path: "/assistance",
    jsonLd: ASSISTANCE_LD,
  });
  const [checkoutPlan, setCheckoutPlan] = useState<CheckoutPlanId | null>(null);
  // Handler centralizado: SOS/Básico/VIP abren la pasarela (#103); el resto va a WhatsApp.
  const handleBuy =
    onBuy ??
    ((planId: string) => {
      if ((CHECKOUT_PLAN_IDS as readonly string[]).includes(planId)) setCheckoutPlan(planId as CheckoutPlanId);
      else defaultBuyHandler(planId);
    });
  const [countdown, setCountdown] = useState(getChristmasCountdown);
  const [showStickyCta, setShowStickyCta] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown(getChristmasCountdown());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setShowStickyCta(window.scrollY > 360);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="bg-white min-h-screen font-sans text-slate-900 pb-24 md:pb-0">
      {checkoutPlan && <AssistanceCheckout planId={checkoutPlan} onClose={() => setCheckoutPlan(null)} />}
      {/* 1. HERO NAVIDEÑO */}
      <section className="relative bg-slate-950 text-white py-14 sm:py-20 px-5 sm:px-6 overflow-hidden">
        {/* Destellos dorados y rojos sutiles en CSS puro */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/3 -right-24 h-80 w-80 rounded-full bg-rose-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-amber-300/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(251,191,36,0.12),transparent_45%),radial-gradient(circle_at_bottom_left,rgba(244,63,94,0.12),transparent_45%)]"
        />

        <div className="relative z-10 max-w-4xl mx-auto text-center">
          {/* Badge de oferta + contador regresivo */}
          <div className="inline-flex flex-col sm:flex-row items-center gap-2 sm:gap-3 py-2 px-4 rounded-2xl sm:rounded-full bg-gradient-to-r from-rose-500/20 via-amber-400/20 to-rose-500/20 border border-amber-300/40 text-amber-200 text-xs sm:text-sm font-bold mb-6 shadow-lg shadow-amber-950/30">
            <span>🎁 Oferta de Navidad — válida hasta el 31 de diciembre</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 border border-amber-400/40 px-2.5 py-0.5 text-amber-300 font-extrabold tabular-nums">
              <Clock className="w-3.5 h-3.5" />
              {countdown.days}d · {String(countdown.hours).padStart(2, "0")}h ·{" "}
              {String(countdown.minutes).padStart(2, "0")}m
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl md:text-6xl font-extrabold tracking-tight mb-5 leading-[1.12]">
            Esta Navidad, que tu único regalo sorpresa{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-yellow-200 to-emerald-300">
              sea uno bueno.
            </span>
          </h1>

          <p className="text-base sm:text-xl text-slate-200 max-w-2xl mx-auto mb-8 leading-relaxed">
            Varado a las 11pm, una multa que no viste, un SOAT vencido…{" "}
            <span className="font-bold text-white">AllAtYou se encarga por ti.</span>
          </p>

          <div className="flex flex-col sm:flex-row gap-3.5 justify-center">
            <a
              href="#precios"
              className="px-7 py-4 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold rounded-xl transition-all transform hover:scale-[1.02] shadow-lg shadow-emerald-950/50 flex items-center justify-center gap-2 text-base"
            >
              Quiero mi asistencia
              <ArrowRight className="w-5 h-5" />
            </a>
            <a
              href={WA_GENERAL_LINK}
              target="_blank"
              rel="noreferrer"
              className="px-7 py-4 bg-white/10 hover:bg-white/20 border border-white/25 text-white font-semibold rounded-xl transition-all backdrop-blur-sm flex items-center justify-center gap-2 text-base"
            >
              <MessageCircle className="w-5 h-5 text-emerald-300" />
              Hablar por WhatsApp
            </a>
          </div>
        </div>
      </section>

      {/* 2. BARRA DE CONFIANZA */}
      <section className="bg-slate-900 border-y border-slate-800 text-slate-100 py-3.5 px-4">
        <div className="max-w-5xl mx-auto text-center text-xs sm:text-sm font-semibold tracking-wide text-amber-200/95">
          24/7 · Sin permanencia · Atención humana real · Cali y Valle del Cauca
        </div>
      </section>

      {/* 3. ¿CUÁNTO TE CUESTA NO TENERLA? */}
      <section className="py-14 sm:py-16 px-5 sm:px-6 bg-white">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-10">
            <span className="inline-block py-1 px-3 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold tracking-wider uppercase mb-3">
              La cuenta real en la calle
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 mb-3">
              ¿Cuánto te cuesta NO tenerla?
            </h2>
            <p className="text-slate-600 max-w-xl mx-auto text-sm sm:text-base">
              Un solo imprevisto en diciembre te sale más caro que todo el año de respaldo.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
            <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-6">
              <div className="flex items-center gap-2 text-rose-700 font-bold text-sm mb-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Grúa particular nocturna
              </div>
              <p className="text-2xl font-extrabold text-slate-900 mb-2">
                ~$250.000 – $400.000*
              </p>
              <p className="text-sm text-slate-600 leading-relaxed">
                Quedarte varado de noche te obliga a pagar la tarifa que te pidan en el momento y sin garantía.
              </p>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-6">
              <div className="flex items-center gap-2 text-rose-700 font-bold text-sm mb-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                SOAT o Tecno vencido
              </div>
              <p className="text-2xl font-extrabold text-slate-900 mb-2">
                ~$650.000* + inmovilización
              </p>
              <p className="text-sm text-slate-600 leading-relaxed">
                Un olvido en el calendario termina en comparendo, grúa de tránsito y días pagando patios.
              </p>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-6">
              <div className="flex items-center gap-2 text-rose-700 font-bold text-sm mb-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Taller sin acompañamiento
              </div>
              <p className="text-2xl font-extrabold text-slate-900 mb-2">
                +$300.000* en sobrecostos
              </p>
              <p className="text-sm text-slate-600 leading-relaxed">
                Repuestos inflados y arreglos innecesarios cuando no tienes a un experto revisando la cotización.
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs text-slate-500 text-center max-w-3xl mx-auto">
            * Valores estimados de referencia. El costo real depende de cada caso: tipo de multa, tipo de grúa,
            distancia, horario y tipo de vehículo.
          </p>

          <div className="mt-8 rounded-2xl bg-slate-900 text-white p-6 sm:p-7 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-lg">
            <p className="text-base sm:text-lg font-bold text-center sm:text-left">
              El Plan SOS cuesta{" "}
              <span className="text-emerald-400 font-extrabold">$75.000 al mes</span>.{" "}
              <span className="text-amber-300">Menos de $2.500 al día.</span>
            </p>
            <a
              href="#precios"
              className="shrink-0 w-full sm:w-auto text-center px-6 py-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-sm transition-colors"
            >
              Ver planes ahora
            </a>
          </div>
        </div>
      </section>

      {/* 4. PRECIOS (#precios) */}
      <section id="precios" className="py-16 sm:py-20 px-5 sm:px-6 bg-slate-50">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-12">
            <span className="inline-block py-1 px-3 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 text-xs font-bold tracking-widest uppercase mb-3">
              Planes y Precios
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 mb-3">
              Elige tu respaldo para esta Navidad
            </h2>
            <p className="text-slate-600 max-w-2xl mx-auto text-sm sm:text-base">
              Protección inmediata para tu carro o el de alguien que quieres. Sin cláusulas de permanencia.
            </p>
          </div>

          {/* Planes Personales B2C — VIP primero en móvil y en el centro en desktop */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="order-2 lg:order-1">
              <PricingCard plan={PLANS[1]} onBuy={handleBuy} />{/* Básico */}
            </div>
            <div className="order-1 lg:order-2">
              <PricingCard plan={PLANS[0]} onBuy={handleBuy} />{/* VIP — centro */}
            </div>
            <div className="order-3">
              <PricingCard plan={PLANS[2]} onBuy={handleBuy} />{/* SOS */}
            </div>
          </div>

          {/* Sección B2B compacta */}
          <div className="mt-14 max-w-4xl mx-auto rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            <div className="text-center mb-6">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Empresas e Inversionistas
              </span>
              <h3 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
                ¿Manejas flota o quieres poner tu carro a producir?
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <CompactB2BCard plan={PLANS[3]} onBuy={handleBuy} />
              <CompactB2BCard plan={PLANS[4]} onBuy={handleBuy} />
            </div>
          </div>

          <p className="text-center text-xs text-slate-500 mt-8">
            * Precios en COP. Algunos planes pueden tener costos adicionales según distancia o condición del vehículo.
          </p>
        </div>
      </section>

      {/* 5. CÓMO FUNCIONA (3 PASOS) */}
      <section className="py-14 sm:py-16 px-5 sm:px-6 bg-white">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-2">
              ¿Cómo funciona?
            </h2>
            <p className="text-slate-600 text-sm sm:text-base">
              Sin papeleo ni llamadas eternas. Actívalo desde tu celular.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <StepCard
              step="1"
              icon={<Sparkles className="w-5 h-5 text-emerald-600" />}
              title="Elige tu plan"
              desc="Escoge SOS, Básico o VIP según el nivel de cobertura que necesitas hoy."
            />
            <StepCard
              step="2"
              icon={<CreditCard className="w-5 h-5 text-emerald-600" />}
              title="Paga con Nequi o Bre-B en 1 minuto"
              desc="Pago rápido y directo desde tu celular, sin tarjetas de crédito obligatorias."
            />
            <StepCard
              step="3"
              icon={<ShieldCheck className="w-5 h-5 text-emerald-600" />}
              title="Quedas protegido hoy mismo"
              desc="Apenas se confirma tu pago activamos tu cobertura y tu línea directa 24/7."
            />
          </div>
        </div>
      </section>

      {/* 6. COMPROMISO DEL FUNDADOR (sin testimonios hasta tener clientes reales) */}
      <section className="py-14 sm:py-16 px-5 sm:px-6 bg-slate-50">
        <div className="max-w-3xl mx-auto">
          <div className="bg-white rounded-3xl border border-slate-200 p-7 sm:p-10 shadow-sm">
            <span className="inline-block py-1 px-3 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 text-xs font-bold tracking-widest uppercase mb-4">
              Mi compromiso contigo
            </span>
            <p className="text-lg sm:text-xl text-slate-800 leading-relaxed mb-6">
              “Creé AllAtYou porque sé lo que es quedarse solo con el carro varado y no saber a quién llamar.
              Mi promesa es simple: cuando nos escribas, te va a contestar una persona que conoce tu caso y
              que se queda contigo hasta que el problema esté resuelto.”
            </p>
            <div className="flex items-center gap-3 pt-5 border-t border-slate-100">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-900 text-emerald-400 font-extrabold">
                O
              </div>
              <div className="text-sm">
                <p className="font-bold text-slate-900">Oscar · Fundador de AllAtYou</p>
                <p className="text-slate-500">Cali, Valle del Cauca</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. ¿QUÉ INCLUYE TU TRANQUILIDAD? (COMPACTO) */}
      <section className="py-14 sm:py-16 px-5 sm:px-6 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-2">
              ¿Qué incluye tu tranquilidad?
            </h2>
            <p className="text-slate-600 max-w-2xl mx-auto text-sm sm:text-base">
              Actuamos como tu gestor y aliado. No somos solo una grúa, somos tu equipo de soporte 24/7.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <ServiceCard
              icon={<ShieldCheck className="w-5 h-5 text-emerald-600" />}
              title="Asistencia en Carretera"
              desc="Acompañamiento en fallas, choques o incidentes. Coordinamos la solución para que no te estreses."
            />
            <ServiceCard
              icon={<Wrench className="w-5 h-5 text-emerald-600" />}
              title="Gestión de Reparaciones"
              desc="Red de mecánicos confiables, precios preferenciales y revisión de cotizaciones sin sobrecostos."
            />
            <ServiceCard
              icon={<FileSearch className="w-5 h-5 text-emerald-600" />}
              title="Peritaje Vehicular"
              desc="Evaluación técnica profesional antes de reparaciones mayores o procesos de compra y venta."
            />
            <ServiceCard
              icon={<BellRing className="w-5 h-5 text-emerald-600" />}
              title="Recordatorios Legales"
              desc="Nunca más una multa por olvido. Te avisamos antes de que venza tu SOAT o Tecnomecánica."
            />
            <ServiceCard
              icon={<HeartHandshake className="w-5 h-5 text-emerald-600" />}
              title="Apoyo en Accidentes"
              desc="Orientación inmediata en caso de tránsito, apoyo en conciliación y asesoría paso a paso."
            />
            <div className="bg-slate-900 rounded-2xl p-5 text-white flex flex-col justify-center">
              <h3 className="text-base font-bold mb-1.5">Más que un seguro</h3>
              <p className="text-slate-300 text-xs mb-3 leading-relaxed">
                Llevamos el historial de tu carro y te acompañamos de forma preventiva.
              </p>
              <ul className="space-y-1.5 text-xs text-emerald-400 font-medium">
                <li className="flex gap-2 items-center">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Atención humana real
                </li>
                <li className="flex gap-2 items-center">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Ahorro real en taller
                </li>
                <li className="flex gap-2 items-center">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Red de confianza en el Valle
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 8. GARANTÍA */}
      <section className="py-10 px-5 sm:px-6 bg-emerald-950 text-white">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-center gap-4 text-center sm:text-left">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/20 text-emerald-300">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-300 mb-1">
              Garantía AllAtYou
            </p>
            <p className="text-base sm:text-lg font-bold">
              Sin permanencia. Si en tu primer mes no sientes el respaldo, cancelas y listo.
            </p>
          </div>
        </div>
      </section>

      {/* 9. PREGUNTAS FRECUENTES */}
      <section className="py-16 px-5 sm:px-6 bg-white">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-10">
            <span className="inline-block py-1 px-3 rounded-full bg-slate-100 text-slate-600 text-xs font-bold tracking-widest uppercase mb-3">
              FAQ
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900">
              Preguntas Frecuentes
            </h2>
          </div>
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
            {FAQS.map((f) => (
              <FaqItem key={f.question} question={f.question} answer={f.answer} />
            ))}
          </div>
        </div>
      </section>

      {/* 10. CTA FINAL PEGAJOSO EN MÓVIL */}
      {showStickyCta && (
        <div className="fixed bottom-0 inset-x-0 z-50 md:hidden bg-slate-950/95 backdrop-blur border-t border-slate-800 px-4 py-3 shadow-2xl">
          <div className="flex items-center justify-between gap-3 max-w-md mx-auto">
            <div>
              <p className="text-[11px] font-semibold text-amber-300 uppercase tracking-wide">
                Oferta de Navidad
              </p>
              <p className="text-sm font-extrabold text-white">
                Desde $75.000/mes
              </p>
            </div>
            <a
              href="#precios"
              className="px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-sm transition-colors shrink-0"
            >
              Contratar
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

function StepCard({
  step,
  icon,
  title,
  desc,
}: {
  step: string;
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="h-10 w-10 rounded-xl bg-emerald-100 flex items-center justify-center">
          {icon}
        </div>
        <span className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">
          Paso {step}
        </span>
      </div>
      <h3 className="text-lg font-bold text-slate-900">{title}</h3>
      <p className="text-sm text-slate-600 leading-relaxed">{desc}</p>
    </div>
  );
}

function ServiceCard({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow flex items-start gap-4">
      <div className="bg-emerald-50 w-11 h-11 rounded-xl flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div>
        <h3 className="text-base font-bold text-slate-900 mb-1">{title}</h3>
        <p className="text-slate-600 leading-relaxed text-xs sm:text-sm">{desc}</p>
      </div>
    </div>
  );
}

function PricingCard({
  plan,
  onBuy,
}: {
  plan: Plan;
  onBuy: (planId: string) => void;
}) {
  if (plan.highlight) {
    return (
      <div className="relative bg-slate-950 text-white rounded-3xl border-2 border-amber-400 shadow-2xl shadow-slate-900/30 p-7 sm:p-8 flex flex-col">
        {plan.badge && (
          <span className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap bg-gradient-to-r from-amber-300 to-yellow-200 text-slate-950 text-xs font-extrabold px-4 py-1.5 rounded-full shadow-lg">
            {plan.badge}
          </span>
        )}
        <div className="flex items-center gap-3 mb-5 mt-1">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
            {plan.icon}
          </div>
          <h3 className="text-xl font-bold">{plan.name}</h3>
        </div>
        <div className="mb-6">
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-extrabold text-emerald-400">{plan.price}</span>
            <span className="text-sm text-slate-300 font-medium">{plan.priceSuffix}</span>
            <span className="text-[10px] font-bold text-slate-300 bg-slate-800 px-2 py-0.5 rounded">
              COP
            </span>
          </div>
          {plan.dailyPrice && (
            <p className="text-xs font-semibold text-amber-300 mt-1">{plan.dailyPrice}</p>
          )}
        </div>
        <ul className="space-y-2.5 mb-6 flex-1">
          {plan.benefits.map((b, i) => (
            <li key={i} className="flex items-start gap-2.5 text-sm text-slate-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              {b}
            </li>
          ))}
        </ul>
        {plan.isGiftable && (
          <p className="flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-200 mb-3">
            <Gift className="w-3.5 h-3.5" />
            Regálalo a alguien que quieres
          </p>
        )}
        <button
          type="button"
          onClick={() => onBuy(plan.id)}
          className="w-full py-3.5 rounded-xl bg-emerald-400 text-slate-950 font-extrabold hover:bg-emerald-300 transition-all shadow-lg cursor-pointer"
        >
          Contratar ahora
        </button>
      </div>
    );
  }

  return (
    <div className="relative bg-white rounded-3xl border border-slate-200 shadow-sm hover:shadow-lg transition-all p-7 sm:p-8 flex flex-col">
      {plan.badge && (
        <span className="absolute -top-3.5 left-7 whitespace-nowrap bg-slate-900 text-white text-xs font-extrabold px-3.5 py-1 rounded-full shadow">
          {plan.badge}
        </span>
      )}
      <div className="flex items-center gap-3 mb-5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
          {plan.icon}
        </div>
        <h3 className="text-lg font-bold text-slate-900">{plan.name}</h3>
      </div>
      <div className="mb-6">
        <div className="flex items-baseline gap-2">
          <span className="text-4xl font-extrabold text-slate-900">{plan.price}</span>
          <span className="text-sm text-slate-500 font-medium leading-tight">{plan.priceSuffix}</span>
          <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
            COP
          </span>
        </div>
        {plan.dailyPrice && (
          <p className="text-xs font-semibold text-emerald-700 mt-1">{plan.dailyPrice}</p>
        )}
      </div>
      <ul className="space-y-2.5 mb-6 flex-1">
        {plan.benefits.map((b, i) => (
          <li key={i} className="flex items-start gap-2.5 text-sm text-slate-700">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            {b}
          </li>
        ))}
      </ul>
      {plan.isGiftable && (
        <p className="flex items-center justify-center gap-1.5 text-xs font-semibold text-rose-700 mb-3">
          <Gift className="w-3.5 h-3.5" />
          Regálalo a alguien que quieres
        </p>
      )}
      <button
        type="button"
        onClick={() => onBuy(plan.id)}
        className="w-full py-3.5 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 transition-all cursor-pointer"
      >
        Contratar ahora
      </button>
    </div>
  );
}

function CompactB2BCard({
  plan,
  onBuy,
}: {
  plan: Plan;
  onBuy: (planId: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 flex flex-col justify-between gap-4">
      <div>
        <div className="flex items-center gap-2.5 mb-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
            {plan.icon}
          </div>
          <div>
            <h4 className="font-bold text-slate-900 text-base leading-tight">{plan.name}</h4>
            <p className="text-sm font-extrabold text-emerald-700">
              {plan.price}{" "}
              <span className="text-xs font-medium text-slate-500">{plan.priceSuffix}</span>
            </p>
          </div>
        </div>
        <ul className="space-y-1.5 mt-3">
          {plan.benefits.map((b, i) => (
            <li key={i} className="flex items-start gap-2 text-xs text-slate-600">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              {b}
            </li>
          ))}
        </ul>
      </div>
      <button
        type="button"
        onClick={() => onBuy(plan.id)}
        className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors cursor-pointer"
      >
        Contratar ahora
      </button>
    </div>
  );
}

function FaqItem({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bg-white">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between gap-4 px-5 sm:px-6 py-4 sm:py-5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <span className="font-semibold text-slate-900 text-sm sm:text-base">{question}</span>
        <ChevronDown
          className={`w-5 h-5 text-emerald-600 shrink-0 transition-transform duration-300 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>
      {open && (
        <div className="px-5 sm:px-6 pb-5">
          <p className="text-slate-600 text-sm leading-relaxed">{answer}</p>
        </div>
      )}
    </div>
  );
}
