/**
 * Transformations modulaires pour le nettoyage CSV (MedusaJS)
 */

// Colonnes typiques de prix dans MedusaJS
const PRICE_COLUMN_PATTERNS = [
  /^price/i,
  /^amount/i,
  /prix/i,
  /montant/i,
  /cost/i,
  /cout/i,
  /tarif/i,
  /_price$/i,
  /_amount$/i
];

// Colonnes typiques de booléens dans MedusaJS
const BOOLEAN_COLUMN_PATTERNS = [
  /^discountable$/i,
  /^manage_inventory$/i,
  /^allow_backorder$/i,
  /^is_/i,
  /^has_/i,
  /disponible/i,
  /actif/i,
  /active/i,
  /enabled/i
];

/**
 * Détecte si une colonne contient des valeurs numériques avec virgule décimale
 */
export function detectDecimalColumns(parsedData) {
  if (parsedData.length < 2) return [];
  
  const headers = parsedData[0]?.cells || [];
  const dataRows = parsedData.slice(1);
  const decimalColumns = [];
  
  headers.forEach((header, colIndex) => {
    // Vérifie si le nom de colonne correspond à un pattern de prix
    const matchesPattern = PRICE_COLUMN_PATTERNS.some(p => p.test(header));
    
    // Vérifie si les valeurs contiennent des virgules décimales
    const hasDecimalCommas = dataRows.some(row => {
      const value = row.cells[colIndex];
      if (!value) return false;
      // Pattern: nombre avec virgule décimale (ex: 9,50 ou 1234,99)
      return /^\d+,\d+$/.test(value.trim());
    });
    
    if (matchesPattern || hasDecimalCommas) {
      decimalColumns.push({
        index: colIndex,
        name: header,
        autoDetected: hasDecimalCommas,
        patternMatch: matchesPattern
      });
    }
  });
  
  return decimalColumns;
}

/**
 * Détecte les colonnes contenant des booléens en français
 */
export function detectBooleanColumns(parsedData) {
  if (parsedData.length < 2) return [];
  
  const headers = parsedData[0]?.cells || [];
  const dataRows = parsedData.slice(1);
  const booleanColumns = [];
  
  const booleanValues = ['vrai', 'faux', 'oui', 'non', '1', '0', 'true', 'false'];
  
  headers.forEach((header, colIndex) => {
    const matchesPattern = BOOLEAN_COLUMN_PATTERNS.some(p => p.test(header));
    
    const hasBooleanValues = dataRows.some(row => {
      const value = row.cells[colIndex]?.toLowerCase().trim();
      return booleanValues.includes(value);
    });
    
    if (matchesPattern || hasBooleanValues) {
      booleanColumns.push({
        index: colIndex,
        name: header,
        autoDetected: hasBooleanValues,
        patternMatch: matchesPattern
      });
    }
  });
  
  return booleanColumns;
}

/**
 * 1. Sanitize Multi-lines: Remplace les retours à la ligne par <br>
 */
export function sanitizeMultilines(parsedData) {
  return parsedData.map(row => ({
    ...row,
    cells: row.cells.map(cell => {
      if (typeof cell !== 'string') return cell;
      return cell.replace(/\r\n|\r|\n/g, '<br>');
    }),
    wasTransformed: true
  }));
}

/**
 * 2. Fix Decimals: Remplace , par . dans les colonnes numériques
 * @param {Array} parsedData - Données parsées
 * @param {Array} columnIndices - Indices des colonnes à traiter (null = auto-détection)
 */
export function fixDecimals(parsedData, columnIndices = null) {
  const columnsToFix = columnIndices || 
    detectDecimalColumns(parsedData).map(c => c.index);
  
  if (columnsToFix.length === 0) return parsedData;
  
  return parsedData.map((row, rowIndex) => {
    if (rowIndex === 0) return row; // Skip header
    
    const newCells = row.cells.map((cell, colIndex) => {
      if (!columnsToFix.includes(colIndex)) return cell;
      if (typeof cell !== 'string') return cell;
      // Remplace la virgule décimale par un point
      return cell.replace(/^(\d+),(\d+)$/, '$1.$2');
    });
    
    return { ...row, cells: newCells, wasTransformed: true };
  });
}

/**
 * 3. Translate Booleans: VRAI/FAUX/OUI/NON/1/0 → true/false
 * @param {Array} parsedData - Données parsées
 * @param {Array} columnIndices - Indices des colonnes à traiter (null = auto-détection)
 */
export function translateBooleans(parsedData, columnIndices = null) {
  const columnsToFix = columnIndices || 
    detectBooleanColumns(parsedData).map(c => c.index);
  
  const trueValues = ['vrai', 'oui', '1', 'true'];
  const falseValues = ['faux', 'non', '0', 'false'];
  
  return parsedData.map((row, rowIndex) => {
    if (rowIndex === 0) return row; // Skip header
    
    const newCells = row.cells.map((cell, colIndex) => {
      if (!columnsToFix.includes(colIndex)) return cell;
      if (typeof cell !== 'string') return cell;
      
      const lower = cell.toLowerCase().trim();
      if (trueValues.includes(lower)) return 'true';
      if (falseValues.includes(lower)) return 'false';
      return cell;
    });
    
    return { ...row, cells: newCells, wasTransformed: true };
  });
}

/**
 * 4. Quote All Fields: Entoure chaque champ de guillemets doubles
 */
export function quoteAllFields(parsedData) {
  // Cette transformation est appliquée lors de l'export, pas sur les données
  // On marque simplement que le quoting global est activé
  return parsedData.map(row => ({
    ...row,
    wasTransformed: true,
    forceQuoting: true
  }));
}

/**
 * 5. Clean for Medusa: Applique toutes les transformations
 */
export function cleanForMedusa(parsedData) {
  let result = parsedData;
  
  // 1. Sanitize multilines
  result = sanitizeMultilines(result);
  
  // 2. Fix decimals (auto-detect)
  result = fixDecimals(result, null);
  
  // 3. Translate booleans (auto-detect)
  result = translateBooleans(result, null);
  
  // 4. Mark for quoting
  result = quoteAllFields(result);
  
  return result;
}

/**
 * Génère le CSV avec options de quoting
 */
export function generateCSVWithOptions(parsedData, separator, forceQuoting = false) {
  const shouldQuoteAll = forceQuoting || parsedData.some(row => row.forceQuoting);
  
  return parsedData.map(row => {
    return row.cells.map(cell => {
      const cellStr = String(cell ?? '');
      
      if (shouldQuoteAll) {
        // Quote everything, escape internal quotes
        return `"${cellStr.replace(/"/g, '""')}"`;
      }
      
      // Quote only if necessary
      if (cellStr.includes(separator) || cellStr.includes('"') || cellStr.includes('\n') || cellStr.includes('<br>')) {
        return `"${cellStr.replace(/"/g, '""')}"`;
      }
      return cellStr;
    }).join(separator);
  }).join('\n');
}

/**
 * Convertit le contenu brut d'un séparateur à un autre
 */
export function convertSeparator(content, fromSep, toSep) {
  const lines = content.split(/\r?\n/);
  
  return lines.map(line => {
    const cells = [];
    let currentCell = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          currentCell += '""';
          i++;
          continue;
        }
        inQuotes = !inQuotes;
        currentCell += char;
        continue;
      }
      
      if (char === fromSep && !inQuotes) {
        cells.push(currentCell);
        currentCell = '';
        continue;
      }
      
      currentCell += char;
    }
    cells.push(currentCell);
    
    return cells.join(toSep);
  }).join('\n');
}

/**
 * Statistiques des transformations appliquées
 */
export function getTransformationStats(parsedData) {
  const decimalCols = detectDecimalColumns(parsedData);
  const booleanCols = detectBooleanColumns(parsedData);
  
  let multilineCount = 0;
  parsedData.forEach(row => {
    row.cells.forEach(cell => {
      if (typeof cell === 'string' && /\r\n|\r|\n/.test(cell)) {
        multilineCount++;
      }
    });
  });
  
  return {
    decimalColumns: decimalCols,
    booleanColumns: booleanCols,
    multilineCells: multilineCount,
    totalRows: parsedData.length,
    hasIssues: decimalCols.length > 0 || booleanCols.length > 0 || multilineCount > 0
  };
}
