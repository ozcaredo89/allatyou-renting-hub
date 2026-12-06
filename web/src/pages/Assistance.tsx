import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BatteryCharging,
  Car,
  Check,
  ChevronDown,
  Clock,
  FileCheck2,
  Gift,
  KeyRound,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  ShieldCheck,
  Siren,
  Sparkles,
  Star,
  Truck,
  Wrench,
  Zap,
} from "lucide-react";
import AssistanceCheckout from "../components/AssistanceCheckout";
import { CHECKOUT_PLAN_IDS, type CheckoutPlanId } from "../constants/assistanceCheckout";
import { ORGANIZATION_LD, SITE_URL, faqPageLd, useSeo, type FaqEntry } from "../lib/seo";

// Reglas de negocio: docs/specs/asistencias.md (#111). No inventar promesas fuera del spec.

const WA_NUMBER = "573238035356";
const waLink = (text: string) => `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(text)}`;
const WA_EMERGENCY_LINK = waLink("🚨 Hola AllAtYou, estoy varado y necesito asistencia. Mi ubicación es: ");
const WA_GENERAL_LINK = waLink("Hola, quiero información sobre los planes de Asistencia Vehicular AllAtYou (Oferta de Navidad).");

const ARRIVAL_PROMISE = "menos de 45 min";
const COVERAGE = "Cali, Jamundí, Yumbo, Palmira y Candelaria";

/** Imágenes opcionales en web/public/assistance/ (generadas con Gemini). Si faltan, se ve un fondo diseñado. */
const IMG = {
  hero: "/assistance/hero-rescate-noche.webp",
  llanta: "/assistance/tecnico-llanta.webp",
  grua: "/assistance/grua-cali.webp",
  regalo: "/assistance/regalo-asistencia.webp",
};

interface Plan {
  id: CheckoutPlanId;
  name: string;
  shortName: string;
  price: number;
  daily: string;
  tagline: string;
  includesPrevious?: string;
  highlights: string[];
  icon: React.ReactNode;
  featured?: boolean;
}

const PLANS: Plan[] = [
  {
    id: "sos",
    name: "Plan SOS / Asistencia en Vía",
    shortName: "SOS",
    price: 75000,
    daily: "$2.500",
    tagline: "Para que nunca te quedes tirado.",
    highlights: [
      `Llegamos en ${ARRIVAL_PROMISE}`,
      "Paso de corriente, cambio de llanta y apertura de puertas",
      "Apoyo en choque o accidente",
      "Gestión de grúa (pagas solo la distancia)",
      "Revisión de multas",
    ],
    icon: <Zap className="h-5 w-5" />,
  },
  {
    id: "basico",
    name: "Plan Básico / Preventivo",
    shortName: "Básico",
    price: 180000,
    daily: "$6.000",
    tagline: "Rescate en vía + tus papeles y tu taller al día.",
    includesPrevious: "Todo lo del SOS, más:",
    highlights: [
      "Revisión semanal de multas",
      "Recordatorios de SOAT y Tecnomecánica",
      "Gestión de reparaciones sin sobrecostos",
      "1 lavada sencilla al mes",
    ],
    icon: <ShieldCheck className="h-5 w-5" />,
  },
  {
    id: "vip",
    name: "Asistencia VIP",
    shortName: "VIP",
    price: 375000,
    daily: "$12.500",
    tagline: "Grúa incluida y tu carro siempre impecable.",
    includesPrevious: "Todo lo del Básico, más:",
    highlights: [
      "Grúa incluida dentro de la ciudad",
      "4 lavadas al mes (1 detallada)",
      "Alineación y balanceo cada 4 meses",
      "Revisión de aceite, amortiguación y ruidos",
      "Calibración de ruedas",
    ],
    icon: <Star className="h-5 w-5" />,
    featured: true,
  },
];

const B2B_PLANS = [
  {
    id: "flotas",
    name: "Asistencia para Flotas",
    price: "$11.900",
    suffix: "diario / vehículo",
    desc: "Multas, revisión periódica, monitoreo en mapa y grúa por distancia.",
  },
  {
    id: "socio",
    name: "Plan Socio AllAtYou",
    price: "50%",
    suffix: "comisión sobre alquileres",
    desc: "Pon tu carro a producir: entregas, inventario de daños y reporte mensual.",
  },
];

/** Comparativa: true = incluido, false = no, string = incluido con detalle. Orden: SOS, Básico, VIP. */
type Cell = boolean | string;
const COMPARISON: { group: string; rows: { label: string; cells: [Cell, Cell, Cell] }[] }[] = [
  {
    group: "Rescate en vía",
    rows: [
      { label: "WhatsApp 24/7 atendido por una persona", cells: [true, true, true] },
      { label: `Llegada en ${ARRIVAL_PROMISE}`, cells: [true, true, true] },
      { label: "Paso de corriente", cells: [true, true, true] },
      { label: "Cambio de llanta", cells: [true, true, true] },
      { label: "Apertura de puertas", cells: [true, true, true] },
      { label: "Apoyo en choque o accidente", cells: [true, true, true] },
      { label: "Grúa", cells: ["Pagas la distancia", "Pagas la distancia", "Incluida en la ciudad"] },
    ],
  },
  {
    group: "Papeles y multas",
    rows: [
      { label: "Revisión de multas", cells: [true, "Semanal", "Semanal"] },
      { label: "Recordatorios de SOAT y Tecnomecánica", cells: [false, true, true] },
    ],
  },
  {
    group: "Taller y cuidado del carro",
    rows: [
      { label: "Gestión de reparaciones sin sobrecostos", cells: [false, true, true] },
      { label: "Lavadas al mes", cells: [false, "1 sencilla", "4 (1 detallada)"] },
      { label: "Alineación y balanceo", cells: [false, false, "Cada 4 meses"] },
      { label: "Revisión de aceite, amortiguación y ruidos", cells: [false, false, true] },
      { label: "Calibración de ruedas", cells: [false, false, true] },
    ],
  },
];

const FAQS: FaqEntry[] = [
  {
    question: "¿En cuánto tiempo llegan?",
    answer: `En ${ARRIVAL_PROMISE} en condiciones normales de tráfico, dentro de nuestra zona de cobertura: ${COVERAGE}.`,
  },
  {
    question: "¿La asistencia funciona de madrugada?",
    answer: "Sí. La línea de WhatsApp funciona 24/7 y te contesta una persona, sin menús ni grabaciones.",
  },
  {
    question: "¿La grúa tiene costo?",
    answer:
      "En el plan VIP la grúa está incluida dentro de la ciudad. En SOS y Básico nosotros la coordinamos con aliados de confianza y tú pagas solo la distancia, sin sobrecostos.",
  },
  {
    question: "¿Me ayudan si no tengo plan?",
    answer:
      "Sí. Escríbenos por WhatsApp con tu ubicación y te cotizamos el servicio en el momento. Con un plan te sale mucho más barato y quedas cubierto todo el mes.",
  },
  {
    question: "¿Los planes tienen cláusula de permanencia?",
    answer: "No. Pagas mes a mes y puedes cancelar cuando quieras.",
  },
  {
    question: "¿El plan cubre el costo de los repuestos?",
    answer:
      "No. Los planes cubren la atención, la coordinación y la gestión. Repuestos y mano de obra de reparaciones los pagas tú, pero con nuestra red de talleres aliados a precio justo y revisando cada cotización.",
  },
  {
    question: "¿Puedo regalar un plan?",
    answer:
      "Sí. Cualquier plan (SOS, Básico o VIP) se puede regalar. Al contratar marca “Es un regalo de Navidad” y escribe el nombre y celular de quien lo recibe; nosotros le damos la bienvenida por WhatsApp.",
  },
  {
    question: "¿Cómo pago?",
    answer:
      "Tocas “Contratar”, envías el valor por Nequi o a nuestra llave Bre-B desde cualquier banco en Colombia y subes la captura del comprobante. Sin tarjeta de crédito. Te llega un correo apenas lo confirmamos.",
  },
  {
    question: "¿Desde cuándo quedo cubierto?",
    answer: "Desde que confirmamos tu pago. Apenas validamos la transferencia activamos tu vehículo y tu línea 24/7.",
  },
];

const formatCop = (n: number) => `$${n.toLocaleString("es-CO")}`;

/** Datos estructurados schema.org de /assistance (#109): servicio con sus planes y precios, FAQ y migas. */
function buildAssistanceLd() {
  const pageUrl = `${SITE_URL}/assistance`;
  const offer = (name: string, description: string, price: number, unit: "MON" | "DAY") => ({
    "@type": "Offer",
    name,
    description,
    price,
    priceCurrency: "COP",
    priceSpecification: {
      "@type": "UnitPriceSpecification",
      price,
      priceCurrency: "COP",
      unitCode: unit,
      referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: unit },
    },
    availability: "https://schema.org/InStock",
    url: `${pageUrl}#planes`,
    seller: { "@id": ORGANIZATION_LD["@id"] },
  });
  const offers = [
    ...PLANS.map((p) => offer(p.name, [p.includesPrevious, ...p.highlights].filter(Boolean).join(", "), p.price, "MON")),
    offer("Asistencia para Flotas", B2B_PLANS[0].desc, 11900, "DAY"),
  ];
  return [
    ORGANIZATION_LD,
    {
      "@type": "Service",
      "@id": `${pageUrl}#service`,
      name: "Asistencia vehicular AllAtYou",
      serviceType: "Asistencia en vía",
      description: `Asistencia vehicular 24/7: llegamos en ${ARRIVAL_PROMISE} en ${COVERAGE}. Paso de corriente, cambio de llanta, apertura de puertas, grúa y apoyo en accidentes. Sin permanencia.`,
      provider: { "@id": ORGANIZATION_LD["@id"] },
      areaServed: ["Cali", "Jamundí", "Yumbo", "Palmira", "Candelaria"].map((name) => ({ "@type": "City", name })),
      url: pageUrl,
      hasOfferCatalog: { "@type": "OfferCatalog", name: "Planes de asistencia vehicular", itemListElement: offers },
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
  const name = B2B_PLANS.find((p) => p.id === planId)?.name ?? planId;
  window.open(waLink(`Hola, quiero información del ${name} de AllAtYou.`), "_blank", "noopener,noreferrer");
}

function getChristmasCountdown() {
  const now = new Date();
  const target = new Date(now.getFullYear(), 11, 31, 23, 59, 59);
  const diff = Math.max(0, target.getTime() - now.getTime());
  return {
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor((diff / 3_600_000) % 24),
    minutes: Math.floor((diff / 60_000) % 60),
  };
}

export default function Assistance({ onBuy }: AssistanceProps) {
  useSeo({
    title: "Asistencia vehicular 24/7 en Cali: llegamos en menos de 45 min | AllAtYou",
    description:
      "¿Varado? Paso de corriente, cambio de llanta, grúa y apoyo en accidentes en Cali, Jamundí, Yumbo, Palmira y Candelaria. Planes desde $75.000/mes ($2.500/día), sin permanencia.",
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
  const [showSticky, setShowSticky] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setCountdown(getChristmasCountdown()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onScroll = () => setShowSticky(window.scrollY > 480);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const countdownText = `${countdown.days}d ${String(countdown.hours).padStart(2, "0")}h ${String(countdown.minutes).padStart(2, "0")}m`;

  return (
    <div className="min-h-screen bg-white font-sans text-slate-900 pb-24 md:pb-0">
      {checkoutPlan && <AssistanceCheckout planId={checkoutPlan} onClose={() => setCheckoutPlan(null)} />}

      {/* 0. FRANJA DE EMERGENCIA: para quien llega varado, con o sin plan */}
      <a
        href={WA_EMERGENCY_LINK}
        target="_blank"
        rel="noreferrer"
        className="group block bg-rose-600 px-4 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-rose-500"
      >
        <span className="inline-flex items-center gap-2">
          <Siren className="h-4 w-4 animate-pulse" />
          ¿Estás varado ahora mismo? Te ayudamos aunque no tengas plan.
          <span className="underline decoration-white/60 underline-offset-2 group-hover:decoration-white">Escríbenos</span>
          <ArrowRight className="h-4 w-4" />
        </span>
      </a>

      {/* 1. HERO: qué es, en 3 segundos */}
      <section className="relative overflow-hidden bg-slate-950 text-white">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(16,185,129,0.22),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(251,191,36,0.14),transparent_50%)]" />
        <ChristmasLights />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pb-14 pt-12 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:pb-20 lg:pt-16">
          <div>
            <div className="mb-5 inline-flex flex-wrap items-center gap-2 rounded-full border border-amber-300/40 bg-amber-300/10 py-1.5 pl-3 pr-1.5 text-xs font-bold text-amber-200 sm:text-sm">
              🎄 Precio de Navidad
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 font-extrabold tabular-nums text-amber-300">
                <Clock className="h-3.5 w-3.5" /> termina en {countdownText}
              </span>
            </div>

            <h1 className="mb-5 text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              ¿Varado en Cali?{" "}
              <span className="bg-gradient-to-r from-emerald-300 to-teal-200 bg-clip-text text-transparent">
                Llegamos en menos de 45 minutos.
              </span>
            </h1>

            <p className="mb-7 max-w-xl text-lg leading-relaxed text-slate-300 sm:text-xl">
              Batería muerta, llanta pinchada, un choque o necesitas grúa: escribes por WhatsApp,{" "}
              <strong className="text-white">te contesta una persona</strong> y vamos por ti. 24/7.
            </p>

            <div className="flex flex-col gap-3 sm:flex-row">
              <a
                href="#planes"
                className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-400 px-7 py-4 text-base font-extrabold text-slate-950 shadow-lg shadow-emerald-500/25 transition-all hover:scale-[1.02] hover:bg-emerald-300"
              >
                Ver planes desde $2.500/día
                <ArrowRight className="h-5 w-5" />
              </a>
              <a
                href={WA_GENERAL_LINK}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/5 px-7 py-4 text-base font-semibold text-white transition-colors hover:bg-white/10"
              >
                <MessageCircle className="h-5 w-5 text-emerald-300" />
                Tengo una pregunta
              </a>
            </div>

            <div className="mt-8 grid max-w-xl grid-cols-3 gap-3">
              <HeroStat icon={<Clock className="h-5 w-5" />} value="< 45 min" label="tiempo de llegada" />
              <HeroStat icon={<MessageCircle className="h-5 w-5" />} value="24/7" label="atención humana" />
              <HeroStat icon={<ShieldCheck className="h-5 w-5" />} value="$0" label="permanencia" />
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <SceneImage
              src={IMG.hero}
              alt="Técnico de AllAtYou llegando de noche a ayudar a un conductor varado en Cali"
              aspect="aspect-[4/5]"
              fallbackIcon={<Car className="h-20 w-20" />}
              fallbackTone="from-emerald-900 via-slate-900 to-slate-950"
            />
            <div className="absolute -bottom-5 left-4 right-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-900/90 p-3.5 shadow-2xl backdrop-blur sm:left-auto sm:right-6 sm:w-72">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-400 text-slate-950">
                <Navigation className="h-5 w-5" />
              </div>
              <div className="text-sm leading-tight">
                <p className="font-bold text-white">Técnico en camino</p>
                <p className="text-slate-400">Cali y área metropolitana</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. BARRA DE CONFIANZA */}
      <section className="border-b border-slate-200 bg-slate-50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-2 px-5 py-4 text-sm font-semibold text-slate-700">
          <TrustItem icon={<MapPin className="h-4 w-4" />} text={COVERAGE} />
          <TrustItem icon={<Clock className="h-4 w-4" />} text="Llegamos en menos de 45 min" />
          <TrustItem icon={<ShieldCheck className="h-4 w-4" />} text="Sin permanencia" />
          <TrustItem icon={<Sparkles className="h-4 w-4" />} text="Pagas con Nequi o Bre-B" />
        </div>
      </section>

      {/* 3. ASÍ TE RESCATAMOS */}
      <section className="px-5 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <SectionHeading
            kicker="Cuando más lo necesitas"
            title="Así te rescatamos"
            subtitle="Sin call center, sin menús, sin esperar en línea. Una persona real se encarga de principio a fin."
          />
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <ol className="relative space-y-6 border-l-2 border-dashed border-emerald-200 pl-8">
              <RescueStep
                n={1}
                title="Nos escribes por WhatsApp"
                desc="Un toque y nos mandas tu ubicación. Te contesta una persona, de día o de madrugada."
                time="0 min"
              />
              <RescueStep
                n={2}
                title="Despachamos ayuda de inmediato"
                desc="Según lo que pasó enviamos al técnico o coordinamos la grúa, y te decimos quién va y por dónde viene."
                time="+5 min"
              />
              <RescueStep
                n={3}
                title="Llegamos en menos de 45 minutos"
                desc="Paso de corriente, cambio de llanta, apertura de puertas o apoyo en un choque, ahí mismo en la vía."
                time="< 45 min"
                highlight
              />
              <RescueStep
                n={4}
                title="Si toca taller, te acompañamos"
                desc="Te llevamos a talleres aliados y revisamos la cotización para que no te cobren de más."
                time="hasta resolverlo"
              />
            </ol>
            <div className="grid grid-cols-2 gap-4">
              <SceneImage
                src={IMG.llanta}
                alt="Técnico cambiando una llanta pinchada en la vía"
                aspect="aspect-[3/4]"
                fallbackIcon={<Wrench className="h-14 w-14" />}
                fallbackTone="from-slate-800 via-slate-900 to-emerald-950"
              />
              <div className="mt-10">
                <SceneImage
                  src={IMG.grua}
                  alt="Grúa cama baja cargando un carro en Cali"
                  aspect="aspect-[3/4]"
                  fallbackIcon={<Truck className="h-14 w-14" />}
                  fallbackTone="from-amber-900 via-slate-900 to-slate-950"
                />
              </div>
            </div>
          </div>

          <div className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <ServiceChip icon={<BatteryCharging className="h-5 w-5" />} label="Paso de corriente" />
            <ServiceChip icon={<Car className="h-5 w-5" />} label="Cambio de llanta" />
            <ServiceChip icon={<KeyRound className="h-5 w-5" />} label="Apertura de puertas" />
            <ServiceChip icon={<AlertTriangle className="h-5 w-5" />} label="Apoyo en choques" />
            <ServiceChip icon={<Truck className="h-5 w-5" />} label="Grúa" />
            <ServiceChip icon={<FileCheck2 className="h-5 w-5" />} label="Multas y papeles" />
          </div>
        </div>
      </section>

      {/* 4. ¿CUÁNTO TE CUESTA NO TENERLA? */}
      <section className="bg-slate-950 px-5 py-16 text-white sm:px-6 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <div className="mb-10 text-center">
            <span className="mb-3 inline-block rounded-full border border-rose-400/40 bg-rose-500/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-rose-300">
              La cuenta real en la calle
            </span>
            <h2 className="mb-3 text-3xl font-black sm:text-4xl">¿Cuánto te cuesta NO tenerla?</h2>
            <p className="mx-auto max-w-2xl text-slate-400">Un solo imprevisto en diciembre te sale más caro que meses de respaldo.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <CostCard title="Grúa particular de noche" amount="$250.000 – $400.000*" desc="Pagas lo que te pidan en el momento, sin garantía y sin saber cuándo llega." />
            <CostCard title="SOAT o Tecno vencido" amount="$650.000* + patios" desc="Un olvido termina en comparendo, grúa de tránsito y días pagando parqueadero." />
            <CostCard title="Taller sin acompañamiento" amount="+$300.000* de más" desc="Repuestos inflados y arreglos innecesarios cuando nadie revisa la cotización." />
          </div>
          <p className="mt-4 text-center text-xs text-slate-500">
            * Valores estimados de referencia. El costo real depende de cada caso: tipo de multa, tipo de grúa, distancia, horario y tipo de vehículo.
          </p>
          <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-emerald-500 to-teal-400 p-6 text-slate-950 sm:flex-row sm:p-8">
            <p className="text-center text-lg font-extrabold sm:text-left sm:text-2xl">
              Con el Plan SOS: <span className="whitespace-nowrap">$2.500 al día</span>{" "}
              <span className="font-semibold">y quedas cubierto todo el mes.</span>
            </p>
            <a href="#planes" className="w-full shrink-0 rounded-2xl bg-slate-950 px-6 py-3.5 text-center font-extrabold text-white transition-colors hover:bg-slate-800 sm:w-auto">
              Protegerme ahora
            </a>
          </div>
        </div>
      </section>

      {/* 5. PLANES */}
      <section id="planes" className="scroll-mt-20 bg-slate-50 px-5 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <SectionHeading
            kicker="Planes y precios"
            title="Elige tu respaldo"
            subtitle="Cada plan incluye todo lo del anterior. Pagas mes a mes, sin permanencia."
          />
          <div className="grid items-stretch gap-6 lg:grid-cols-3">
            {PLANS.map((plan) => (
              <PlanCard key={plan.id} plan={plan} onBuy={handleBuy} />
            ))}
          </div>

          <ComparisonTable onBuy={handleBuy} />

          <p className="mt-6 text-center text-xs text-slate-500">
            Precios en pesos colombianos (COP). Repuestos y mano de obra de reparaciones no incluidos.
          </p>
        </div>
      </section>

      {/* 6. REGALO DE NAVIDAD */}
      <section className="relative overflow-hidden bg-gradient-to-br from-rose-700 via-rose-800 to-slate-950 px-5 py-16 text-white sm:px-6 sm:py-20">
        <ChristmasLights />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-2">
          <div>
            <span className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-amber-200">
              <Gift className="h-4 w-4" /> Regalo de Navidad
            </span>
            <h2 className="mb-4 text-3xl font-black leading-tight sm:text-5xl">
              El regalo que sí van a usar.
            </h2>
            <p className="mb-6 text-lg text-rose-100">
              Para tus papás, tu pareja o tu hijo que acaba de sacar el pase: la tranquilidad de saber que si se varan,
              alguien llega por ellos en menos de 45 minutos.
            </p>
            <ul className="mb-8 space-y-3 text-rose-50">
              <GiftStep n={1} text="Elige el plan y toca “Contratar”." />
              <GiftStep n={2} text="Marca “Es un regalo de Navidad” y escribe su nombre y celular." />
              <GiftStep n={3} text="Le damos la bienvenida por WhatsApp de tu parte. 🎁" />
            </ul>
            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => handleBuy("vip")}
                className="flex items-center justify-center gap-2 rounded-2xl bg-amber-300 px-7 py-4 font-extrabold text-slate-950 transition-all hover:scale-[1.02] hover:bg-amber-200"
              >
                <Gift className="h-5 w-5" /> Regalar VIP
              </button>
              <button
                type="button"
                onClick={() => handleBuy("sos")}
                className="rounded-2xl border border-white/30 px-7 py-4 font-bold text-white transition-colors hover:bg-white/10"
              >
                Regalar SOS ($75.000)
              </button>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-md">
            <SceneImage
              src={IMG.regalo}
              alt="Caja de regalo navideña con una llave de carro y moño verde"
              aspect="aspect-square"
              fallbackIcon={<Gift className="h-20 w-20" />}
              fallbackTone="from-rose-600 via-rose-800 to-slate-950"
            />
            <GiftCard />
          </div>
        </div>
      </section>

      {/* 7. COMPROMISO DEL FUNDADOR (sin testimonios hasta tener clientes reales; ver spec) */}
      <section className="px-5 py-16 sm:px-6">
        <div className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-7 shadow-sm sm:p-10">
          <span className="mb-4 inline-block rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-emerald-700">
            Mi compromiso contigo
          </span>
          <p className="mb-6 text-lg leading-relaxed text-slate-800 sm:text-xl">
            “Creé AllAtYou porque sé lo que es quedarse solo con el carro varado y no saber a quién llamar. Mi promesa es
            simple: cuando nos escribas, te va a contestar una persona que conoce tu caso y que se queda contigo hasta que
            el problema esté resuelto.”
          </p>
          <div className="flex items-center gap-3 border-t border-slate-100 pt-5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-900 font-extrabold text-emerald-400">O</div>
            <div className="text-sm">
              <p className="font-bold text-slate-900">Oscar · Fundador de AllAtYou</p>
              <p className="text-slate-500">Cali, Valle del Cauca</p>
            </div>
          </div>
        </div>
        <div className="mx-auto mt-6 flex max-w-3xl items-center gap-4 rounded-2xl bg-emerald-950 p-5 text-white">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-800">
            <ShieldCheck className="h-6 w-6 text-emerald-300" />
          </div>
          <p className="font-semibold">
            <span className="block text-xs font-bold uppercase tracking-widest text-emerald-300">Garantía AllAtYou</span>
            Sin permanencia. Si en tu primer mes no sientes el respaldo, cancelas y listo.
          </p>
        </div>
      </section>

      {/* 8. FAQ */}
      <section className="bg-slate-50 px-5 py-16 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <SectionHeading kicker="FAQ" title="Preguntas frecuentes" />
          <div className="divide-y divide-slate-200 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            {FAQS.map((f) => (
              <FaqItem key={f.question} question={f.question} answer={f.answer} />
            ))}
          </div>
        </div>
      </section>

      {/* 9. EMPRESAS (B2B, aparte para no distraer) */}
      <section className="px-5 py-12 sm:px-6">
        <div className="mx-auto max-w-4xl">
          <p className="mb-4 text-center text-xs font-bold uppercase tracking-widest text-slate-500">¿Empresa o inversionista?</p>
          <div className="grid gap-4 md:grid-cols-2">
            {B2B_PLANS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleBuy(p.id)}
                className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-emerald-400"
              >
                <div>
                  <p className="font-bold text-slate-900">{p.name}</p>
                  <p className="text-sm text-slate-500">
                    <strong className="text-emerald-700">{p.price}</strong> {p.suffix}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{p.desc}</p>
                </div>
                <ArrowRight className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-1 group-hover:text-emerald-600" />
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 10. CIERRE */}
      <section className="relative overflow-hidden bg-slate-950 px-5 py-16 text-center text-white sm:px-6 sm:py-20">
        <ChristmasLights />
        <div className="relative mx-auto max-w-2xl">
          <h2 className="mb-4 text-3xl font-black leading-tight sm:text-5xl">No esperes a quedarte varado para buscar ayuda.</h2>
          <p className="mb-8 text-lg text-slate-400">
            Precio de Navidad por <span className="font-bold tabular-nums text-amber-300">{countdownText}</span> más.
          </p>
          <a
            href="#planes"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-400 px-8 py-4 text-lg font-extrabold text-slate-950 shadow-lg shadow-emerald-500/25 transition-all hover:scale-[1.02] hover:bg-emerald-300"
          >
            Elegir mi plan <ArrowRight className="h-5 w-5" />
          </a>
        </div>
      </section>

      {/* BARRA FIJA MÓVIL: emergencia + planes */}
      {showSticky && (
        <div className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-800 bg-slate-950/95 px-3 py-3 shadow-2xl backdrop-blur md:hidden">
          <div className="mx-auto flex max-w-md gap-2">
            <a
              href={WA_EMERGENCY_LINK}
              target="_blank"
              rel="noreferrer"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-3 text-sm font-extrabold text-white"
            >
              <Siren className="h-4 w-4" /> Estoy varado
            </a>
            <a href="#planes" className="flex flex-[1.3] items-center justify-center gap-1.5 rounded-xl bg-emerald-400 py-3 text-sm font-extrabold text-slate-950">
              Planes desde $2.500/día
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── Componentes de apoyo ───────────────────────── */

/** Imagen con respaldo diseñado: si el archivo aún no existe, se ve un fondo con ícono en vez de una imagen rota. */
function SceneImage({
  src,
  alt,
  aspect,
  fallbackIcon,
  fallbackTone,
}: {
  src: string;
  alt: string;
  aspect: string;
  fallbackIcon: React.ReactNode;
  fallbackTone: string;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`relative ${aspect} w-full overflow-hidden rounded-3xl bg-gradient-to-br ${fallbackTone} shadow-2xl ring-1 ring-white/10`}>
      {!failed ? (
        <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center" role="img" aria-label={alt}>
          <div aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.12),transparent_45%)]" />
          <div aria-hidden className="absolute inset-0 opacity-20 [background-image:radial-gradient(rgba(255,255,255,0.6)_1px,transparent_1px)] [background-size:18px_18px]" />
          <div className="relative flex h-32 w-32 items-center justify-center rounded-full bg-white/10 text-white/80 ring-8 ring-white/5">
            {fallbackIcon}
          </div>
        </div>
      )}
    </div>
  );
}

/** Luces navideñas en CSS puro (decorativas). */
function ChristmasLights() {
  const colors = ["bg-amber-300", "bg-rose-400", "bg-emerald-300", "bg-sky-300"];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 flex justify-between px-4 opacity-70">
      {Array.from({ length: 24 }).map((_, i) => (
        <span
          key={i}
          className={`mt-2 h-2 w-2 rounded-full ${colors[i % colors.length]} animate-pulse shadow-[0_0_12px_currentColor]`}
          style={{ animationDelay: `${(i % 6) * 0.25}s`, marginTop: i % 2 ? 10 : 4 }}
        />
      ))}
    </div>
  );
}

function HeroStat({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-center">
      <div className="mb-1 flex justify-center text-emerald-300">{icon}</div>
      <p className="text-lg font-black leading-none sm:text-xl">{value}</p>
      <p className="mt-1 text-[11px] leading-tight text-slate-400 sm:text-xs">{label}</p>
    </div>
  );
}

function TrustItem({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-emerald-600">{icon}</span>
      {text}
    </span>
  );
}

function SectionHeading({ kicker, title, subtitle }: { kicker: string; title: string; subtitle?: string }) {
  return (
    <div className="mb-10 text-center sm:mb-12">
      <span className="mb-3 inline-block rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-emerald-700">
        {kicker}
      </span>
      <h2 className="mb-3 text-3xl font-black text-slate-900 sm:text-4xl">{title}</h2>
      {subtitle && <p className="mx-auto max-w-2xl text-slate-600">{subtitle}</p>}
    </div>
  );
}

function RescueStep({ n, title, desc, time, highlight }: { n: number; title: string; desc: string; time: string; highlight?: boolean }) {
  return (
    <li className="relative">
      <span
        className={`absolute -left-[49px] flex h-9 w-9 items-center justify-center rounded-full text-sm font-black ring-4 ring-white ${
          highlight ? "bg-emerald-500 text-white" : "bg-slate-900 text-emerald-300"
        }`}
      >
        {n}
      </span>
      <div className={`rounded-2xl p-4 ${highlight ? "bg-emerald-50 ring-1 ring-emerald-200" : ""}`}>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-bold text-slate-900">{title}</h3>
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${highlight ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-600"}`}>
            {time}
          </span>
        </div>
        <p className="text-slate-600">{desc}</p>
      </div>
    </li>
  );
}

function ServiceChip({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-center text-sm font-semibold text-slate-800">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">{icon}</span>
      {label}
    </div>
  );
}

function CostCard({ title, amount, desc }: { title: string; amount: string; desc: string }) {
  return (
    <div className="rounded-3xl border border-rose-500/20 bg-rose-500/5 p-6">
      <p className="mb-3 inline-flex items-center gap-2 text-sm font-bold text-rose-300">
        <AlertTriangle className="h-4 w-4" /> {title}
      </p>
      <p className="mb-2 text-2xl font-black text-white">{amount}</p>
      <p className="text-sm text-slate-400">{desc}</p>
    </div>
  );
}

function PlanCard({ plan, onBuy }: { plan: Plan; onBuy: (id: string) => void }) {
  const f = plan.featured;
  return (
    <div
      className={`relative flex flex-col rounded-3xl p-7 ${
        f ? "bg-slate-950 text-white shadow-2xl shadow-emerald-900/20 ring-2 ring-amber-300 lg:-my-4 lg:py-11" : "border border-slate-200 bg-white"
      }`}
    >
      {f && (
        <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-300 px-4 py-1 text-xs font-extrabold text-slate-950 shadow">
          🎄 El favorito de Navidad
        </span>
      )}
      <div className="mb-4 flex items-center gap-3">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${f ? "bg-amber-300/15 text-amber-300" : "bg-emerald-50 text-emerald-600"}`}>
          {plan.icon}
        </span>
        <h3 className="text-xl font-extrabold">{plan.shortName}</h3>
      </div>
      <p className={`mb-5 text-sm ${f ? "text-slate-300" : "text-slate-600"}`}>{plan.tagline}</p>

      <div className="mb-1 flex items-baseline gap-1">
        <span className={`text-5xl font-black tracking-tight ${f ? "text-emerald-400" : "text-slate-900"}`}>{plan.daily}</span>
        <span className={`text-sm font-semibold ${f ? "text-slate-300" : "text-slate-500"}`}>/ día</span>
      </div>
      <p className={`mb-6 text-sm ${f ? "text-slate-400" : "text-slate-500"}`}>{formatCop(plan.price)} al mes · sin permanencia</p>

      {plan.includesPrevious && <p className={`mb-3 text-sm font-bold ${f ? "text-amber-300" : "text-emerald-700"}`}>{plan.includesPrevious}</p>}
      <ul className="mb-8 flex-1 space-y-2.5">
        {plan.highlights.map((h) => (
          <li key={h} className="flex items-start gap-2.5 text-sm">
            <Check className={`mt-0.5 h-4 w-4 shrink-0 ${f ? "text-emerald-400" : "text-emerald-600"}`} />
            <span className={f ? "text-slate-200" : "text-slate-700"}>{h}</span>
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={() => onBuy(plan.id)}
        className={`w-full rounded-2xl py-4 text-base font-extrabold transition-all hover:scale-[1.02] ${
          f ? "bg-emerald-400 text-slate-950 hover:bg-emerald-300" : "bg-slate-900 text-white hover:bg-slate-800"
        }`}
      >
        Contratar {plan.shortName}
      </button>
      <button
        type="button"
        onClick={() => onBuy(plan.id)}
        className={`mt-3 inline-flex items-center justify-center gap-1.5 text-sm font-semibold ${f ? "text-amber-300 hover:text-amber-200" : "text-rose-600 hover:text-rose-500"}`}
      >
        <Gift className="h-4 w-4" /> Regalárselo a alguien
      </button>
    </div>
  );
}

function ComparisonTable({ onBuy }: { onBuy: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-14">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="mx-auto flex items-center gap-2 rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-800 transition-colors hover:border-emerald-400"
      >
        {open ? "Ocultar" : "Ver"} la comparación completa
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-6 overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="p-4 text-left font-semibold text-slate-500">Incluye</th>
                {PLANS.map((p) => (
                  <th key={p.id} className={`p-4 text-center ${p.featured ? "bg-slate-950 text-white" : "text-slate-900"}`}>
                    <span className="block text-base font-extrabold">{p.shortName}</span>
                    <span className={`text-xs font-semibold ${p.featured ? "text-emerald-400" : "text-slate-500"}`}>{formatCop(p.price)}/mes</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARISON.map((g) => (
                <ComparisonGroup key={g.group} group={g} />
              ))}
              <tr>
                <td className="p-4" />
                {PLANS.map((p) => (
                  <td key={p.id} className={`p-4 text-center ${p.featured ? "bg-slate-950" : ""}`}>
                    <button
                      type="button"
                      onClick={() => onBuy(p.id)}
                      className={`rounded-xl px-4 py-2.5 text-xs font-extrabold ${p.featured ? "bg-emerald-400 text-slate-950" : "bg-slate-900 text-white"}`}
                    >
                      Contratar
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ComparisonGroup({ group }: { group: (typeof COMPARISON)[number] }) {
  return (
    <>
      <tr className="bg-slate-50">
        <td colSpan={4} className="px-4 py-2 text-xs font-bold uppercase tracking-widest text-slate-500">
          {group.group}
        </td>
      </tr>
      {group.rows.map((r) => (
        <tr key={r.label} className="border-b border-slate-100">
          <td className="p-4 text-slate-700">{r.label}</td>
          {r.cells.map((c, i) => {
            const featured = PLANS[i].featured;
            return (
              <td key={i} className={`p-4 text-center ${featured ? "bg-slate-950 text-white" : ""}`}>
                {c === true ? (
                  <Check className={`mx-auto h-5 w-5 ${featured ? "text-emerald-400" : "text-emerald-600"}`} />
                ) : c === false ? (
                  <Minus className="mx-auto h-4 w-4 text-slate-300" />
                ) : (
                  <span className={`text-xs font-semibold ${featured ? "text-emerald-300" : "text-slate-700"}`}>{c}</span>
                )}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}

function GiftStep({ n, text }: { n: number; text: string }) {
  return (
    <li className="flex items-start gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-300 text-sm font-black text-slate-950">{n}</span>
      <span className="pt-0.5">{text}</span>
    </li>
  );
}

/** Tarjeta de regalo ilustrativa (muestra cómo se ve el detalle; no es un comprobante). */
function GiftCard() {
  return (
    <div className="absolute -bottom-6 -left-2 w-64 rotate-[-4deg] rounded-2xl bg-gradient-to-br from-amber-200 to-amber-400 p-4 text-slate-950 shadow-2xl sm:-left-8">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-black uppercase tracking-widest">Tarjeta de regalo</span>
        <Gift className="h-5 w-5" />
      </div>
      <p className="text-xl font-black leading-tight">Asistencia VIP</p>
      <p className="mb-3 text-xs font-semibold opacity-80">1 mes de respaldo 24/7</p>
      <div className="flex items-center justify-between border-t border-slate-950/20 pt-2 text-xs font-semibold">
        <span>Para: Mamá ❤️</span>
        <span className="flex items-center gap-1">
          <ShieldCheck className="h-3 w-3" /> AllAtYou
        </span>
      </div>
    </div>
  );
}

function FaqItem({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50 sm:px-6 sm:py-5"
      >
        <span className="text-sm font-semibold text-slate-900 sm:text-base">{question}</span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-emerald-600 transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <p className="px-5 pb-5 text-sm leading-relaxed text-slate-600 sm:px-6">{answer}</p>}
    </div>
  );
}
