import { Router, Request, Response } from "express";
import multer from "multer";
import { uploadToR2 } from "../lib/r2";
import { parseReceipt, normalizeOcrDate, normalizeOcrTime } from "../lib/ocr";
import { compareReceiptOcr } from "../lib/receiptOcrPilot";
import { parseSoatDocument } from "../lib/soatParser";
import { basicAuth } from "../middleware/basicAuth";
import { supabase } from "../lib/supabase";
import { NO_DRIVER_IMAGE_HASHES } from "../lib/knownReceiptTemplates";

const r = Router();

// GET /uploads/templates — Hashes conocidos de plantillas que NO son comprobantes reales.
// El frontend los consulta para la validación client-side sin duplicar constantes.
r.get("/templates", (_req: Request, res: Response) => {
  return res.json({ no_driver_image_hashes: NO_DRIVER_IMAGE_HASHES });
});

// Configuración de Multer (Subida en memoria)
// Soporta PDFs de contratos escaneados y fotos de alta resolución hasta 30MB
const upload = multer({ 
  storage: multer.memoryStorage(), 
  limits: { fileSize: 30 * 1024 * 1024 } 
});

r.post("/", (req: Request, res: Response, next) => {
  upload.single("file")(req, res, (err: any) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({ 
            error: "El archivo es demasiado pesado (máximo 30MB). Por favor comprímelo antes de subirlo." 
          });
        }
        return res.status(400).json({ error: `Error en la subida: ${err.message}` });
      }
      return res.status(500).json({ error: err.message || "Error procesando el archivo" });
    }
    next();
  });
}, async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: "file is required" });

    // --- 1. VALIDACIÓN (Mantenemos tu lógica original) ---
    // Esto es muy bueno, evita que suban .exe o scripts raros
    const isImage = file.mimetype.startsWith("image/");
    const isPdf = file.mimetype === "application/pdf";

    if (!isImage && !isPdf) {
        return res.status(400).json({ error: "Only image files and PDFs are allowed" });
    }
    // ----------------------------------------------------

    // 2. Decidir carpeta
    // Si el frontend manda un campo "folder", lo usamos. Si no, va a "proofs" por defecto.
    // Esto mantiene la compatibilidad con lo que ya tenías.
    const folder = req.body.folder || "proofs";

    console.log(`📤 Subiendo a R2 [${folder}]: ${file.originalname}`);

    // --- 3. SUBIDA A CLOUDFLARE R2 Y OCR CONCURRENTE ---
    let publicUrl: string;
    let ocrData = null;
    let upload_id: number | null = null;

    if (folder === "proofs" && isImage) {
      const started = performance.now();
      let baselineMs = 0;
      const baseline = parseReceipt(file.buffer, file.mimetype).catch(err => {
        console.warn("⚠️ OCR error (no crítico):", err);
        return null;
      }).finally(() => { baselineMs = Math.round(performance.now() - started); });
      let resolveUploadId!: (id: number | null) => void;
      const uploadId = new Promise<number | null>((resolve) => { resolveUploadId = resolve; });
      void compareReceiptOcr({
        buffer: file.buffer, mimeType: file.mimetype, baseline, uploadId, baselineMs: () => baselineMs,
      }).catch(() => console.warn("[receipt-ocr-pilot] Error guardando la comparación"));
      // Intentamos subir a R2 y parsear OCR
      try {
        const [urlResult, ocrResult] = await Promise.all([
          uploadToR2(file, folder),
          baseline
        ]);
        publicUrl = urlResult;
        ocrData = ocrResult;
        
        if (ocrData) {
          // Guardar en la DB de forma segura (Zero-Trust)
          const safeDate = normalizeOcrDate(ocrData.receipt_date);
          const safeTime = normalizeOcrTime(ocrData.receipt_time);
          const safeAmount =
            typeof ocrData.amount === "number" && !Number.isNaN(ocrData.amount)
              ? Math.round(ocrData.amount)
              : null;

          const { data: dbRecord, error: dbError } = await supabase
            .from("receipt_uploads")
            .insert([{
              url: publicUrl,
              reference_number: ocrData.reference_number || null,
              provider_name: ocrData.provider_name || null,
              receipt_date: safeDate,
              receipt_time: safeTime,
              amount: safeAmount,
              ocr_status: ocrData.status || "unverified"
            }])
            .select("id")
            .single();
            
          if (!dbError && dbRecord) {
            upload_id = dbRecord.id;
          } else {
            console.error("❌ Error guardando receipt_uploads:", dbError);
          }
        }
      } catch (uploadErr: any) {
        console.error("❌ Error en uploadToR2 con OCR:", uploadErr);
        throw uploadErr;
      } finally {
        resolveUploadId(upload_id);
      }
    } else {
      // Solo subimos a R2
      publicUrl = await uploadToR2(file, folder);
    }

    console.log(`✅ Éxito: ${publicUrl}`);

    // 4. Respuesta al Frontend
    // El frontend recibe { url: "...", upload_id: 123, ocrData: {...} }
    return res.status(201).json({ url: publicUrl, upload_id, ocrData });

  } catch (e: any) {
    console.error("❌ Error en upload:", e);
    return res.status(500).json({ error: e.message || "upload failed" });
  }
});

/**
 * POST /uploads/soat
 * Requiere autenticación de administrador (Basic Auth) para prevenir consumo
 * no autorizado de créditos de IA (Gemini) y almacenamiento en Cloudflare R2.
 */
r.post("/soat", basicAuth, (req: Request, res: Response, next) => {
  upload.single("file")(req, res, (err: any) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({ 
            error: "El archivo es demasiado pesado (máximo 30MB). Por favor comprímelo antes de subirlo." 
          });
        }
        return res.status(400).json({ error: `Error en la subida: ${err.message}` });
      }
      return res.status(500).json({ error: err.message || "Error procesando el archivo" });
    }
    next();
  });
}, async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: "file is required" });

    const isImage = file.mimetype.startsWith("image/");
    const isPdf = file.mimetype === "application/pdf";

    if (!isImage && !isPdf) {
      return res.status(400).json({ error: "Only image files and PDFs are allowed" });
    }

    const folder = req.body.folder || "vehicles";
    console.log(`📤 Subiendo SOAT a R2 [${folder}]: ${file.originalname}`);

    const [publicUrl, soatData] = await Promise.all([
      uploadToR2(file, folder),
      parseSoatDocument(file.buffer, file.mimetype).catch(err => {
        console.warn("⚠️ Error analizando SOAT con OCR:", err);
        return {
          plate: null,
          start_date: null,
          expires_at: null,
          insurance_company: null,
          policy_number: null,
          error: err?.message,
        };
      }),
    ]);

    console.log(`✅ SOAT subido: ${publicUrl}, vencimiento: ${soatData.expires_at || 'no detectado'}`);
    return res.status(201).json({ url: publicUrl, data: soatData });
  } catch (e: any) {
    console.error("❌ Error en upload SOAT:", e);
    return res.status(500).json({ error: e.message || "upload failed" });
  }
});

export default r;
