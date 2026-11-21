import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod/v4';
import type { Settings } from '../db';

const Recognition = z.object({
  name: z.string().describe('Produktname ohne Marke, z. B. "Repair Shampoo"'),
  brand: z.string().describe('Marke, leer wenn nicht erkennbar'),
  category: z.string().describe('Eine Kategorie aus der vorgegebenen Liste'),
  size: z.number().nullable().describe('Füllmenge als Zahl, null wenn nicht lesbar'),
  unit: z.enum(['ml', 'g', 'Stück']).nullable(),
  bestBefore: z.string().nullable().describe('Mindesthaltbarkeitsdatum als YYYY-MM-DD; bei nur Monat/Jahr den letzten Tag des Monats; null wenn nicht lesbar'),
  paoMonths: z.number().nullable().describe('Zahl aus dem PAO-Symbol (offener Tiegel, z. B. 12M → 12), null wenn nicht sichtbar'),
  fillPercent: z.number().nullable().describe('Geschätzter Füllstand 0–100 NUR wenn die Verpackung durchsichtig ist und der Inhalt sichtbar ist, sonst null'),
  fillConfidence: z.enum(['hoch', 'mittel', 'niedrig']).nullable(),
  uncertainFields: z.array(z.enum(['name', 'brand', 'category', 'size', 'bestBefore', 'paoMonths'])).describe('Felder, bei denen du unsicher bist'),
  avoidedIngredientsFound: z.array(z.string()).describe('Welche der zu meidenden Inhaltsstoffe auf dem Etikett stehen'),
});

export type RecognitionResult = z.infer<typeof Recognition>;

function client(settings: Settings) {
  if (!settings.apiKey) throw new Error('Kein API-Key hinterlegt. Bitte unter „Mehr → KI-Fotoerkennung“ eintragen.');
  return new Anthropic({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
}

function imageBlock(dataUrl: string) {
  const [meta, data] = dataUrl.split(',');
  const media = (meta.match(/data:(.*?);/)?.[1] ?? 'image/jpeg') as 'image/jpeg' | 'image/png' | 'image/webp';
  return { type: 'image' as const, source: { type: 'base64' as const, media_type: media, data } };
}

export async function recognizeProduct(images: string[], settings: Settings): Promise<RecognitionResult> {
  const avoid = settings.avoidIngredients.length ? settings.avoidIngredients.join(', ') : 'keine';
  const res = await client(settings).messages.parse({
    model: settings.model,
    max_tokens: 4000,
    output_config: { effort: 'low', format: zodOutputFormat(Recognition) },
    messages: [
      {
        role: 'user',
        content: [
          ...images.map(imageBlock),
          {
            type: 'text',
            text:
              'Das sind Fotos eines Drogerieprodukts (ggf. Vorder- und Rückseite). Lies die Angaben vom Etikett ab.\n' +
              `Erlaubte Kategorien: ${settings.categories.join(', ')}.\n` +
              `Zu meidende Inhaltsstoffe: ${avoid}.\n` +
              'Erfinde nichts: Was nicht lesbar ist, ist null bzw. leer und gehört in uncertainFields. ' +
              'Den Füllstand schätzt du nur bei durchsichtiger Verpackung mit sichtbarem Inhalt, sonst null.',
          },
        ],
      },
    ],
  });
  if (res.stop_reason === 'refusal') throw new Error('Die KI hat die Anfrage abgelehnt. Bitte manuell erfassen.');
  if (!res.parsed_output) throw new Error('Die KI-Antwort konnte nicht gelesen werden. Bitte noch einmal versuchen.');
  return res.parsed_output;
}

const FillOnly = z.object({
  fillPercent: z.number().nullable(),
  fillConfidence: z.enum(['hoch', 'mittel', 'niedrig']).nullable(),
});

export async function estimateFill(image: string, settings: Settings) {
  const res = await client(settings).messages.parse({
    model: settings.model,
    max_tokens: 2000,
    output_config: { effort: 'low', format: zodOutputFormat(FillOnly) },
    messages: [
      {
        role: 'user',
        content: [
          imageBlock(image),
          {
            type: 'text',
            text: 'Schätze den Füllstand (0–100 %) dieses Drogerieprodukts. Nur wenn der Inhalt durch die Verpackung sichtbar ist, sonst fillPercent null.',
          },
        ],
      },
    ],
  });
  if (res.stop_reason === 'refusal' || !res.parsed_output) return { fillPercent: null, fillConfidence: null };
  return res.parsed_output;
}

export async function testKey(settings: Settings): Promise<string> {
  const res = await client(settings).messages.create({
    model: settings.model,
    max_tokens: 200,
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content: 'Antworte nur mit: OK' }],
  });
  return res.content.find((b) => b.type === 'text')?.text ?? 'OK';
}
