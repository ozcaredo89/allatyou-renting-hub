import { useEffect, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { Instagram, Facebook, ArrowRight, Key, Tag, Sparkles } from "lucide-react";
import Logo from "../components/Logo";
import { TrustSection } from "../components/TrustSection";
import { FaqSection } from "../components/MarketingSections";
import { LANDING_FAQS } from "../constants/landingFaqs";
import { ORGANIZATION_LD, SITE_URL, faqPageLd, useSeo } from "../lib/seo";

import { TabIncome } from "./landing_views/TabIncome";
import { TabBusiness } from "./landing_views/TabBusiness";
import { TabServices } from "./landing_views/TabServices";
import { ChatWidget } from "../components/ChatWidget";

const WHATSAPP_URL = "https://wa.me/573113738912?text=Hola%20AllAtYou%2C%20vengo%20de%20la%20web%20y%20quiero%20m%C3%A1s%20info.";

/** Datos estructurados schema.org de la landing (#109). */
const LANDING_LD = [
  ORGANIZATION_LD,
  {
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: "AllAtYou",
    url: SITE_URL,
    inLanguage: "es-CO",
    publisher: { "@id": ORGANIZATION_LD["@id"] },
  },
  {
    "@type": "ItemList",
    name: "Servicios AllAtYou",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Asistencia vehicular 24/7", url: `${SITE_URL}/assistance` },
      { "@type": "ListItem", position: 2, name: "Carros en renta y venta", url: `${SITE_URL}/rent` },
      { "@type": "ListItem", position: 3, name: "Publica tu carro y genera ingresos", url: `${SITE_URL}/rent-your-car` },
    ],
  },
  faqPageLd(LANDING_FAQS.map((f) => ({ question: f.q, answer: f.a }))),
];

type TabId = "ingresos" | "negocios" | "servicios";

export default function Landing() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [referralCode, setReferralCode] = useState<string | null>(null);
  useSeo({
    title: "AllAtYou | Renta de carros, administración de flota y asistencia vehicular en Cali",
    description:
      "Pon tu carro a producir con conductores verificados, renta o compra un carro listo para trabajar y protégelo con asistencia vehicular 24/7 en Cali y el Valle del Cauca.",
    path: "/",
    jsonLd: LANDING_LD,
  });

  // Determinar la pestaña activa
  const activeTabFromUrl = searchParams.get("tab") as TabId | null;
  const activeTab: TabId = activeTabFromUrl === "negocios" || activeTabFromUrl === "servicios" 
    ? activeTabFromUrl 
    : "ingresos";

  const handleTabChange = (tabId: TabId) => {
    const newParams = new URLSearchParams(searchParams);
    newParams.set("tab", tabId);
    setSearchParams(newParams);
  };

  useEffect(() => {
    const hash = window.location.hash;
    if (hash) {
      setTimeout(() => {
        const element = document.getElementById(hash.replace("#", ""));
        if (element) element.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 600);
    }
    const ref = searchParams.get("ref");
    if (ref) setReferralCode(ref);
  }, [searchParams]);

  return (
    <div className="min-h-screen font-sans text-[#eaf0ff] selection:bg-emerald-500/30 selection:text-emerald-200"
         style={{
           backgroundColor: "#070c17",
           backgroundImage: `
             radial-gradient(1000px 520px at 15% -5%, rgba(16, 185, 129, 0.18), transparent 65%),
             radial-gradient(800px 480px at 90% 25%, rgba(45, 212, 191, 0.10), transparent 60%),
             radial-gradient(900px 600px at 50% 115%, rgba(14, 165, 233, 0.07), transparent 60%)
           `
         }}>

      {/* NAVBAR */}
      <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-[#070c17]/75 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
             <Logo className="h-9 md:h-10 w-auto" />

             {/* ACCESO RÁPIDO A CARROS DISPONIBLES */}
             <Link
               to="/rent"
               className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 text-xs font-bold transition-all hover:scale-105"
             >
               <span className="relative flex h-2 w-2">
                 <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                 <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
               </span>
               🚗 Carros Listos
             </Link>
          </div>

          <nav className="hidden md:flex gap-5 text-sm font-medium text-slate-400 items-center whitespace-nowrap">
            <Link to="/rent" className="hover:text-emerald-400 transition-colors flex items-center gap-1">
              <Key className="w-3.5 h-3.5 text-emerald-400" /> Renta
            </Link>
            <Link to="/rent" className="hover:text-teal-300 transition-colors flex items-center gap-1">
              <Tag className="w-3.5 h-3.5 text-teal-300" /> Venta
            </Link>
            <Link to="/rent-your-car" className="text-slate-300 hover:text-white transition-colors">
              Publicar Carro
            </Link>

            {activeTab === 'ingresos' && (
              <>
                <a href="#como" className="hover:text-white transition-colors">Cómo funciona</a>
                <a href="#flujo" className="hover:text-white transition-colors">Dinero</a>
              </>
            )}
            {activeTab === 'negocios' && (
              <a href="#talleres" className="hover:text-white transition-colors">Software para Talleres</a>
            )}
            <a href="#faq" className="hover:text-white transition-colors">FAQ</a>
          </nav>

          <div className="flex items-center gap-2 md:gap-4">
            {/* Social Icons */}
            <div className="hidden sm:flex items-center gap-2 md:gap-3 pr-2 md:pr-3 border-r border-white/[0.08]">
              <a href="https://www.instagram.com/allatyourenting/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="text-slate-400 hover:text-pink-500 transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
                <Instagram className="w-5 h-5" />
              </a>
              <a href="https://www.facebook.com/profile.php?id=61587315881723" target="_blank" rel="noopener noreferrer" aria-label="Facebook" className="text-slate-400 hover:text-sky-500 transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
                <Facebook className="w-5 h-5" />
              </a>
              <a href="https://www.tiktok.com/@allatyourenting" target="_blank" rel="noopener noreferrer" aria-label="TikTok" className="text-slate-400 hover:text-white transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/></svg>
              </a>
            </div>
            {/* WhatsApp CTA */}
             <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 hover:brightness-110 px-4 py-2 text-xs font-bold shadow-lg shadow-emerald-500/20 transition-all hover:-translate-y-1">
               WhatsApp
             </a>
          </div>
        </div>
      </header>

      {/* BANNER DESTACADO: CARROS LISTOS PARA ALQUILER Y VENTA */}
      <div className="bg-gradient-to-r from-emerald-950/70 via-[#0a1322]/80 to-teal-950/60 border-b border-white/[0.08] py-3.5 px-4 backdrop-blur-xs">
        <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div className="flex items-center gap-2.5">
            <span className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <p className="text-xs sm:text-sm text-slate-200">
              <strong className="text-white">¿Buscas un carro listo para entrega inmediata?</strong> Flota verificada disponible para <span className="text-emerald-400 font-bold">Alquiler</span> y para <span className="text-teal-300 font-bold">Venta</span>.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/rent"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 hover:brightness-110 text-xs font-black shadow-md shadow-emerald-500/20 transition-all"
            >
              Ver Carros Listos <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/rent-your-car"
              className="inline-flex items-center px-3 py-1.5 rounded-lg border border-white/20 hover:bg-white/10 text-white text-xs font-semibold transition-all"
            >
              Publicar mi carro
            </Link>
          </div>
        </div>
      </div>

      {/* SELECTOR DE PESTAÑAS (TABS) */}
      <div className="border-b border-white/5 bg-white/[0.01]">
        <div className="mx-auto max-w-6xl px-4">
          <div className="flex overflow-x-auto whitespace-nowrap gap-2 py-4 pb-2 scrollbar-hide">
            <button
              onClick={() => handleTabChange('ingresos')}
              className={`shrink-0 px-5 py-2.5 rounded-full text-sm font-bold transition-all ${
                activeTab === 'ingresos' 
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30' 
                  : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              💰 Genera Ingresos
            </button>
            <button
              onClick={() => handleTabChange('servicios')}
              className={`shrink-0 px-5 py-2.5 rounded-full text-sm font-bold transition-all ${
                activeTab === 'servicios' 
                  ? 'bg-sky-500/10 text-sky-400 border border-sky-500/30' 
                  : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              🚗 Para tu Vehículo
            </button>
            <button
              onClick={() => handleTabChange('negocios')}
              className={`shrink-0 px-5 py-2.5 rounded-full text-sm font-bold transition-all ${
                activeTab === 'negocios' 
                  ? 'bg-violet-500/10 text-violet-400 border border-violet-500/30' 
                  : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              🏢 Para Negocios
            </button>
          </div>
        </div>
      </div>

      <main className="pb-20 pt-10">
        {/* RENDERIZADO CONDICIONAL POR CSS (Evita unmount y pérdida de estado) */}
        <div className={activeTab === 'ingresos' ? 'block' : 'hidden'}>
          <TabIncome referralCode={referralCode} />
        </div>
        
        <div className={activeTab === 'servicios' ? 'block' : 'hidden'}>
          <TabServices />
        </div>

        <div className={activeTab === 'negocios' ? 'block' : 'hidden'}>
          <TabBusiness />
        </div>

        {/* SECCIONES GLOBALES */}
        <div className="mx-auto max-w-6xl px-4 mt-12">
          <TrustSection />

          <section id="faq" className="mb-20 rounded-3xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] border border-white/[0.08] bg-[#101a33]/50 p-8">
              <h2 className="text-2xl font-bold text-white mb-6">Preguntas frecuentes</h2>
              <FaqSection />
          </section>
        </div>
      </main>

      <footer className="border-t border-white/[0.08] pt-12 pb-8 text-center text-xs text-slate-500">
        <div className="flex justify-center items-center gap-6 mb-4">
          <Link to="/rent" className="hover:text-emerald-400 transition-colors text-sm font-medium">Catálogo de Carros</Link>
          <Link to="/rent-your-car" className="hover:text-emerald-400 transition-colors text-sm font-medium">Publicar Carro</Link>
          <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="hover:text-emerald-400 transition-colors text-sm font-medium">WhatsApp Soporte</a>
          <a href="mailto:contacto@allatyou.com" className="hover:text-emerald-400 transition-colors text-sm font-medium">Email</a>
        </div>
        {/* Social Icons - Mobile Friendly */}
        <div className="flex justify-center items-center gap-5 mb-8">
           <a href="https://www.instagram.com/allatyourenting/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="text-slate-400 hover:text-pink-500 transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
              <Instagram className="w-5 h-5" />
           </a>
           <a href="https://www.facebook.com/profile.php?id=61587315881723" target="_blank" rel="noopener noreferrer" aria-label="Facebook" className="text-slate-400 hover:text-sky-500 transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
              <Facebook className="w-5 h-5" />
           </a>
           <a href="https://www.tiktok.com/@allatyourenting" target="_blank" rel="noopener noreferrer" aria-label="TikTok" className="text-slate-400 hover:text-white transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/></svg>
           </a>
        </div>
        <p className="mb-2">© {new Date().getFullYear()} AllAtYou Renting S.A.S — NIT 901.995.593 — Cali, Colombia.</p>
      </footer>
      
      <ChatWidget />
    </div>
  );
}
