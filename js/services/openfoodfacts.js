// Eagle Gym — OpenFoodFacts Barcode & Produktsuche + Kamera-Barcode-Scanner (html5-qrcode)

function parseNutriment(n, keys, multiplier = 1) {
  for (const k of keys) {
    if (n && n[k] !== undefined && n[k] !== null && n[k] !== '') {
      const val = Number(n[k]);
      if (!isNaN(val)) return Math.round(val * multiplier * 100) / 100;
    }
  }
  return 0;
}

function mapOffProduct(p) {
  const n = p.nutriments || {};
  const kcal =
    parseNutriment(n, ['energy-kcal_100g', 'energy-kcal']) ||
    Math.round(parseNutriment(n, ['energy-kj_100g', 'energy_100g']) / 4.184);

  // OpenFoodFacts speichert manche Mikros in Gramm statt mg/µg — daher sorgfältige Umrechnung:
  const toMg = (val) => (val > 0 && val < 2 ? Math.round(val * 1000 * 10) / 10 : Math.round(val * 10) / 10);
  const toUg = (val) => (val > 0 && val < 0.01 ? Math.round(val * 1e6 * 10) / 10 : Math.round(val * 10) / 10);

  const sodiumMg =
    n['sodium_100g'] !== undefined
      ? Math.round(Number(n['sodium_100g']) * 1000)
      : n['salt_100g'] !== undefined
        ? Math.round(Number(n['salt_100g']) * 400)
        : 0;

  return {
    barcode: p.code || '',
    name: p.product_name_de || p.product_name || p.generic_name_de || 'Unbekanntes Produkt',
    brand: p.brands ? p.brands.split(',')[0].trim() : '',
    imageUrl: p.image_front_small_url || p.image_small_url || '',
    servingSize: p.serving_size || '',
    servingGrams: parseFloat(p.serving_quantity) || 100,
    per100g: {
      calories: Math.round(kcal || 0),
      protein: parseNutriment(n, ['proteins_100g']),
      carbs: parseNutriment(n, ['carbohydrates_100g']),
      fat: parseNutriment(n, ['fat_100g']),
      fiber: parseNutriment(n, ['fiber_100g']),
      micros: {
        vitaminD: toUg(parseNutriment(n, ['vitamin-d_100g'])),
        vitaminB12: toUg(parseNutriment(n, ['vitamin-b12_100g'])),
        vitaminC: toMg(parseNutriment(n, ['vitamin-c_100g'])),
        iron: toMg(parseNutriment(n, ['iron_100g'])),
        magnesium: toMg(parseNutriment(n, ['magnesium_100g'])),
        zinc: toMg(parseNutriment(n, ['zinc_100g'])),
        calcium: toMg(parseNutriment(n, ['calcium_100g'])),
        potassium: toMg(parseNutriment(n, ['potassium_100g'])),
        sodium: sodiumMg,
        omega3: parseNutriment(n, ['omega-3-fat_100g'])
      }
    }
  };
}

export async function lookupBarcode(barcode) {
  const clean = String(barcode || '').replace(/\D/g, '');
  if (clean.length < 6) throw new Error('Bitte einen gültigen Strichcode (EAN/UPC) eingeben.');

  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json?fields=code,product_name,product_name_de,generic_name_de,brands,nutriments,serving_size,serving_quantity,image_front_small_url`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('OpenFoodFacts ist gerade nicht erreichbar.');
  const data = await res.json();
  if (data.status !== 1 || !data.product) {
    throw new Error(`Kein Produkt für Barcode ${clean} gefunden. Du kannst es manuell oder per Foto/KI erfassen.`);
  }
  return mapOffProduct(data.product);
}

export async function searchOpenFoodFacts(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const url = `https://de.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=12&fields=code,product_name,product_name_de,brands,nutriments,serving_size,serving_quantity,image_front_small_url`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Produktsuche fehlgeschlagen.');
  const data = await res.json();
  return (data.products || [])
    .filter((p) => (p.product_name_de || p.product_name) && p.nutriments)
    .map(mapOffProduct);
}

// Kamera-Scanner-Verwaltung über globales Html5Qrcode
let activeScanner = null;

export async function startBarcodeCamera(elementId, onDetected, onError) {
  await stopBarcodeCamera();
  if (typeof window.Html5Qrcode === 'undefined') {
    throw new Error('Barcode-Scanner-Bibliothek wird noch geladen. Bitte kurz warten oder EAN manuell eintippen.');
  }

  const formats = window.Html5QrcodeSupportedFormats
    ? [
        window.Html5QrcodeSupportedFormats.EAN_13,
        window.Html5QrcodeSupportedFormats.EAN_8,
        window.Html5QrcodeSupportedFormats.UPC_A,
        window.Html5QrcodeSupportedFormats.UPC_E,
        window.Html5QrcodeSupportedFormats.CODE_128
      ]
    : undefined;

  activeScanner = new window.Html5Qrcode(elementId, formats ? { formatsToSupport: formats, verbose: false } : false);

  try {
    await activeScanner.start(
      { facingMode: 'environment' },
      { fps: 12, qrbox: { width: 260, height: 120 }, aspectRatio: 1.5 },
      async (decodedText) => {
        await stopBarcodeCamera();
        onDetected(decodedText);
      },
      () => {}
    );
  } catch (err) {
    activeScanner = null;
    if (onError) onError(err);
    throw err;
  }
}

export async function stopBarcodeCamera() {
  if (activeScanner) {
    try {
      if (activeScanner.isScanning) await activeScanner.stop();
      await activeScanner.clear();
    } catch {}
    activeScanner = null;
  }
}
