import { GoogleGenAI, HarmCategory, HarmBlockThreshold } from "@google/genai";

// Use the stable image generation model
const MODEL_NAME = "gemini-2.5-flash-image";

const safetySettings = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
];

function cleanBase64(dataUrl: string) {
  if (!dataUrl) return "";
  return dataUrl.split(',')[1] || dataUrl; 
}

export async function generateImage(
  prompt: string, 
  imageBase64?: string, 
  maskBase64?: string, 
  inputType: 'sketch' | '3d' = 'sketch',
  styleBase64?: string,
  aspectRatio: string = '1:1',
  userApiKey?: string
): Promise<string> {
  
  // Use the provided key or fallback to environment
  const apiKey = userApiKey || process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) throw new Error("API Key not found. Please enter it in Settings or configure environment.");

  const ai = new GoogleGenAI({ apiKey });

  try {
    const parts: any[] = [];
    
    // Instrucciones Maestras
    let systemPrompt = "ROLE: Expert Architectural Visualizer. OUTPUT: Photorealistic Render.";

    if (styleBase64) {
      systemPrompt += " TASK: STYLE TRANSFER. Apply the style of the reference image.";
    }

    if (imageBase64) {
      // INPAINTING LOGIC
      if (maskBase64) {
        systemPrompt += `
          TASK: INPAINTING / PARTIAL EDITING.
          You are provided with an input image and a mask image.
          
          CRITICAL INSTRUCTIONS:
          1. The mask image defines the EXACT region to change.
          2. The user's prompt applies ONLY to the masked region.
          3. The rest of the image (transparent/unmasked area) must remain PIXEL-PERFECT IDENTICAL to the original.
          4. The mask is BINARY. Any non-transparent pixel is a target.
          5. Blend the changes naturally.
          
          Do NOT regenerate the whole image. Focus strictly on the masked region.
        `;
      } else {
        if (inputType === '3d') {
          systemPrompt += " MODE: 3D MODEL. Ignore flat textures. Use input as wireframe. Re-texture with PBR materials.";
        } else {
          systemPrompt += " MODE: SKETCH. Interpret lines as structure. Fix perspective. Render realistically.";
        }
      }

      parts.push({ text: systemPrompt });
      
      parts.push({ text: "INPUT IMAGE:" });
      parts.push({ inlineData: { data: cleanBase64(imageBase64), mimeType: "image/png" } });

      if (styleBase64) {
        parts.push({ text: "STYLE REFERENCE:" });
        parts.push({ inlineData: { data: cleanBase64(styleBase64), mimeType: "image/png" } });
      }

      if (maskBase64) {
        parts.push({ text: "MASK IMAGE:" });
        parts.push({ inlineData: { data: cleanBase64(maskBase64), mimeType: "image/png" } });
      }

      parts.push({ text: "USER REQUEST: " + prompt });

    } else {
      // Text-to-Image Mode
      parts.push({ text: systemPrompt + " USER REQUEST: " + prompt });
    }

    console.log(`📡 Conectando a ${MODEL_NAME}...`);
    
    const config: any = {
        safetySettings: safetySettings,
        generationConfig: { 
            temperature: maskBase64 ? 0.15 : 0.45 
        }
    };

    // Aspect ratio might not be supported by 1.5 Pro in the same way, but keeping it for config
    // if (aspectRatio) {
    //    config.imageConfig = { aspectRatio: aspectRatio };
    // }
    
    const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: config
    });

    // Extract Image
    for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          return `data:image/png;base64,${part.inlineData.data}`;
        }
    }
    
    throw new Error("La IA no devolvió imagen. Respuesta vacía o formato incorrecto.");

  } catch (error: any) {
    console.error("❌ Error API Detallado:", error);
    if (error.message?.includes("Payload")) {
        throw new Error("IMAGEN MUY GRANDE. Usa una más pequeña para probar.");
    }
    if (error.message?.includes("404")) {
        throw new Error(`MODELO NO ENCONTRADO: ${MODEL_NAME}. Verifica tu acceso o API Key.`);
    }
    throw error;
  }
}

// Aliases para compatibilidad con App.tsx
export const generateArchitecturalViz = (
    prompt: string, 
    contextString: string = '', 
    _renderMode: string = 'realistic', 
    negativePrompt?: string, 
    aspectRatio: string = '1:1',
    apiKey?: string
) => {
    let fullPrompt = prompt;
    if (contextString) fullPrompt += ` ${contextString}`;
    if (negativePrompt) fullPrompt += ` (Exclude: ${negativePrompt})`;
    
    return generateImage(fullPrompt, undefined, undefined, 'sketch', undefined, aspectRatio, apiKey);
};

export const editArchitecturalViz = (
    baseImageBase64: string, 
    prompt: string, 
    contextString: string, 
    maskBase64?: string, 
    _referenceImages: string[] = [], 
    _renderMode: string = 'realistic', 
    negativePrompt?: string, 
    aspectRatio: string = '1:1', 
    styleBase64?: string, 
    inputType: 'sketch' | '3d' = 'sketch',
    apiKey?: string
) => {
    // Combine context into prompt if present
    let fullPrompt = prompt;
    if (contextString) fullPrompt += ` ${contextString}`;
    if (negativePrompt) fullPrompt += ` (Exclude: ${negativePrompt})`;

    // Map the App.tsx arguments to the simple generateImage function
    return generateImage(fullPrompt, baseImageBase64, maskBase64, inputType, styleBase64, aspectRatio, apiKey);
};

export const enhanceArchitecturalPrompt = async (text: string) => text;